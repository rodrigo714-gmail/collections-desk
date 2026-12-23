import type { CaseState } from './caseState'
import { addDays, formatDate, isDate } from './dates'
import type { Draft, EventType, ISODate } from './types'

/** Catches typos such as the wrong year. It is a guard, not a credit policy. */
export const MAX_DAYS_AWAY = 90
const MIN_NOTE = 5
const MIN_REFERENCE = 3

export type Errors = Record<string, string>

function futureDate(value: string, today: ISODate, earliest: ISODate): string | null {
  if (!value) return 'Choose a date.'
  if (!isDate(value)) return 'Enter a real calendar date.'
  if (value < earliest) return earliest === today ? 'Choose today or a later date.' : 'Choose a date after today.'
  if (value > addDays(today, MAX_DAYS_AWAY)) return `Choose a date within ${MAX_DAYS_AWAY} days. Check the year.`
  return null
}

/** Says the minimum only to someone who did write something. */
function atLeast(min: number, value: string, what: string): string | null {
  const { length } = value.trim()
  if (length >= min) return null
  return length ? `${what} Use at least ${min} characters.` : what
}
const note = (value: string, what: string) => atLeast(MIN_NOTE, value, what)

/** Why an action is not available for this invoice right now, or null if it is. */
export function blockedReason(c: CaseState, type: EventType): string | null {
  if (type === 'voided') return null
  if (c.settled) return 'This invoice is resolved. Undo the last entry to reopen it.'
  if (type === 'promise_recorded' && c.dispute) return 'Resolve the dispute first. A promise would hide an open claim.'
  if (type === 'dispute_resolved' && !c.dispute) return 'There is no open dispute.'
  if (type === 'action_completed' && !c.plan) return 'There is no planned action to finish.'
  return null
}

export function validate(draft: Draft, c: CaseState, today: ISODate): Errors {
  const blocked = blockedReason(c, draft.type)
  if (blocked) return { form: blocked }

  const errors: Errors = {}
  const check = (field: string, message: string | null) => { if (message) errors[field] = message }

  switch (draft.type) {
    case 'followup_logged':
      check('channel', draft.channel ? null : 'Choose a channel.')
      if (draft.replied) check('note', note(draft.note, 'Write what the customer said.'))
      check('checkBackOn', futureDate(draft.checkBackOn ?? '', today, addDays(today, 1)))
      break
    case 'action_planned':
      check('action', note(draft.next.action, 'Describe a concrete next action.'))
      check('dueDate', futureDate(draft.next.dueDate, today, today))
      break
    case 'action_completed':
      check('contact', draft.contact ? null : 'Choose whether anyone reached the customer.')
      check('note', note(draft.note, 'Write the result of the action.'))
      break
    case 'promise_recorded':
      check('promisedFor', futureDate(draft.promisedFor, today, today))
      break
    case 'dispute_recorded':
      check('reason', draft.reason ? null : 'Choose what the dispute is about.')
      check('note', note(draft.note, 'Write what the customer disputes.'))
      break
    case 'dispute_resolved':
      check('note', note(draft.note, 'Write how the dispute was settled.'))
      break
    case 'payment_received':
      if (!draft.receivedOn) check('receivedOn', 'Choose a date.')
      else if (!isDate(draft.receivedOn)) check('receivedOn', 'Enter a real calendar date.')
      else if (draft.receivedOn > today) check('receivedOn', 'A payment cannot be received in the future. Record a promise instead.')
      else if (draft.receivedOn < addDays(today, -MAX_DAYS_AWAY)) check('receivedOn', `Choose a date after ${formatDate(addDays(today, -MAX_DAYS_AWAY - 1))}. Check the year.`)
      check('reference', atLeast(MIN_REFERENCE, draft.reference, 'Enter the bank or remittance reference.'))
      break
    case 'closed_without_payment':
      check('reason', draft.reason ? null : 'Choose a reason.')
      check('note', note(draft.note, 'Write who approved this and why.'))
      break
    case 'voided':
      break
  }
  return errors
}
