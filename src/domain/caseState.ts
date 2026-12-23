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
  /** `check_back` = we contacted the customer and are waiting; `planned` = work nobody has done yet. */
  next: (NextAction & { kind: 'planned' | 'check_back'; setOn: ISODate | null }) | null
  /** Follow-ups since the customer last engaged. */
  unanswered: number
  everContacted: boolean
  /** The account manager finished an action and nothing newer has been recorded. */
  managerReported: boolean
}

/** Replays an invoice's events. State is never stored, so it cannot disagree with the history. */
export function buildCase(invoice: Invoice, allEvents: CaseEvent[]): CaseState {
  const history = allEvents.filter((e) => e.invoiceId === invoice.id)
  const voidedIds = new Set(history.flatMap((e) => (e.type === 'voided' ? [e.targetId] : [])))
  const state: CaseState = {
    invoice, history, voidedIds,
    settled: null, dispute: null, promisedFor: null, next: null, unanswered: 0, everContacted: false, managerReported: false,
  }

  for (const event of history) {
    if (voidedIds.has(event.id)) continue
    if (event.type !== 'voided') state.managerReported = event.type === 'action_completed' && state.next?.owner === 'account_manager'
    switch (event.type) {
      case 'followup_logged':
        state.everContacted = true
        state.unanswered = event.replied ? 0 : state.unanswered + 1
        state.next = event.checkBackOn
          ? { kind: 'check_back', owner: 'operator', action: 'Check for a reply or payment', dueDate: event.checkBackOn, setOn: event.at }
          : null
        break
      case 'action_planned':
        state.next = { kind: 'planned', ...event.next, setOn: event.at }
        break
      case 'action_completed':
        if (state.dispute) state.dispute.worked = true
        state.next = null
        break
      case 'promise_recorded':
        state.everContacted = true
        state.unanswered = 0
        state.promisedFor = event.promisedFor
        state.next = null
        break
      case 'dispute_recorded':
        // An older promise or plan no longer describes what happens next.
        state.everContacted = true
        state.unanswered = 0
        state.dispute = { reason: event.reason, checked: event.checked, worked: false }
        state.promisedFor = null
        state.next = null
        break
      case 'dispute_resolved':
        state.dispute = null
        state.next = null
        break
      case 'payment_received':
        state.settled = { kind: 'paid', on: event.receivedOn }
        state.next = null
        break
      case 'closed_without_payment':
        state.settled = { kind: 'closed', reason: event.reason }
        state.next = null
        break
      case 'voided':
        break
    }
  }
  return state
}

/** The newest operator entry that can still be undone. Sample facts cannot be. */
export function lastUndoable(c: CaseState): CaseEvent | null {
  return c.history.findLast((e) => e.source === 'operator' && e.type !== 'voided' && !c.voidedIds.has(e.id)) ?? null
}
