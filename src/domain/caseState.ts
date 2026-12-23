import type { CaseEvent, CloseReason, DisputeReason, Invoice, ISODate, NextAction } from './types'

export interface CaseState {
  invoice: Invoice
  /** Full history, including entries that were undone. */
  history: CaseEvent[]
  voidedIds: Set<string>
  settled: { kind: 'paid'; on: ISODate } | { kind: 'closed'; reason: CloseReason } | null
  /** `worked` = someone finished an action on it, so there should be a result to record. */
  dispute: { reason: DisputeReason; checked: boolean; worked: boolean } | null
  promisedFor: ISODate | null
  /** Earlier promises whose day passed before something replaced them. The current one is not counted here. */
  brokenBefore: number
  /** Work nobody has done yet. Logging a follow-up does not finish it. */
  plan: (NextAction & { setOn: ISODate | null }) | null
  /** We contacted the customer and will look again on this day. */
  checkBack: { on: ISODate; setOn: ISODate | null; replied: boolean } | null
  /** Follow-ups since the customer last engaged. */
  unanswered: number
  everContacted: boolean
  /** The account manager finished an action and nothing newer has been recorded. */
  managerReported: boolean
  /** The account manager already stepped in and the customer has not engaged since. */
  managerTried: boolean
}

/** Replays an invoice's events. State is never stored, so it cannot disagree with the history. */
export function buildCase(invoice: Invoice, allEvents: CaseEvent[]): CaseState {
  const history = allEvents.filter((e) => e.invoiceId === invoice.id)
  const voidedIds = new Set(history.flatMap((e) => (e.type === 'voided' ? [e.targetId] : [])))
  const state: CaseState = {
    invoice, history, voidedIds,
    settled: null, dispute: null, promisedFor: null, brokenBefore: 0, plan: null, checkBack: null,
    unanswered: 0, everContacted: false, managerReported: false, managerTried: false,
  }

  for (const event of history) {
    if (voidedIds.has(event.id)) continue
    if (event.type !== 'voided') state.managerReported = event.type === 'action_completed' && state.plan?.owner === 'account_manager'
    switch (event.type) {
      case 'followup_logged':
        recordContact(state, event.replied)
        state.checkBack = event.checkBackOn ? { on: event.checkBackOn, setOn: event.at, replied: event.replied } : null
        break
      case 'action_planned':
        state.plan = { ...event.next, setOn: event.at }
        state.checkBack = null
        break
      case 'action_completed':
        if (state.dispute) state.dispute.worked = true
        if (state.managerReported) state.managerTried = true
        // These results need a decision now, not on the day we meant to look for a reply.
        if (state.dispute || state.managerReported) state.checkBack = null
        if (event.contact && event.contact !== 'none') recordContact(state, event.contact === 'replied')
        state.plan = null
        break
      case 'promise_recorded':
        recordContact(state, true)
        retirePromise(state, event.at)
        state.promisedFor = event.promisedFor
        state.plan = state.checkBack = null
        break
      case 'dispute_recorded':
        recordContact(state, true)
        // A new dispute makes an older promise or plan obsolete. An update to one leaves its plan alone.
        if (!state.dispute) state.plan = null
        state.dispute = { reason: event.reason, checked: event.checked, worked: false }
        retirePromise(state, event.at)
        state.checkBack = null
        break
      case 'dispute_resolved':
        state.dispute = null
        state.managerTried = false
        state.plan = state.checkBack = null
        break
      case 'payment_received':
        state.settled = { kind: 'paid', on: event.receivedOn }
        state.plan = state.checkBack = null
        break
      case 'closed_without_payment':
        state.settled = { kind: 'closed', reason: event.reason }
        state.plan = state.checkBack = null
        break
      case 'voided':
        break
    }
  }
  return state
}

/** A date changed in time was not broken. Without a day for the change we cannot tell, so we do not count it. */
function retirePromise(state: CaseState, on: ISODate | null) {
  if (state.promisedFor && on && on > state.promisedFor) state.brokenBefore++
  state.promisedFor = null
}

function recordContact(state: CaseState, engaged: boolean) {
  state.everContacted = true
  state.unanswered = engaged ? 0 : state.unanswered + 1
  if (engaged) state.managerTried = false
}

/** The newest operator entry that can still be undone. Sample facts cannot be. */
export function lastUndoable(c: CaseState): CaseEvent | null {
  return c.history.findLast((e) => e.source === 'operator' && e.type !== 'voided' && !c.voidedIds.has(e.id)) ?? null
}
