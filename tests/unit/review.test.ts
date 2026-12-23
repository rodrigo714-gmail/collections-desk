import { describe, expect, it } from 'vitest'
import { addDays } from '../../src/domain/dates'
import { buildDesk } from '../../src/domain/desk'
import { INVOICES, SAMPLE_DAY, SEED_EVENTS } from '../../src/domain/seed'
import type { CaseEvent } from '../../src/domain/types'
import { validate } from '../../src/domain/validation'
import { freshState, merge, parseSaved, type Saved } from '../../src/storage'

// Regressions found in an outside review of the first version.
type Step = { type: CaseEvent['type'] } & Record<string, unknown>
const day = (d: number) => addDays(SAMPLE_DAY, d)
const deskWith = (id: string, steps: Step[], today = SAMPLE_DAY) => {
  const events = steps.map((s, i) => ({ ...s, id: `r${i}`, invoiceId: id, at: SAMPLE_DAY, source: 'operator' }) as unknown as CaseEvent)
  return buildDesk(INVOICES, [...SEED_EVENTS, ...events], today)
}
const find = (id: string, steps: Step[], today = SAMPLE_DAY) => {
  return deskWith(id, steps, today).items.find((i) => i.c.invoice.id === id)!
}
const plan = (owner: string, due: number, action = 'Compare the delivery record'): Step => ({ type: 'action_planned', next: { owner, action, dueDate: day(due) } })
const done = (contact: string): Step => ({ type: 'action_completed', contact, note: 'Result noted' })
const followup = (due: number, replied = false): Step => ({ type: 'followup_logged', channel: 'email', replied, note: 'Asked for news', checkBackOn: day(due) })

describe('escalation', () => {
  const reported = [plan('account_manager', 2), done('none')]

  it('is not suggested again after the account manager stepped in', () => {
    const after = find('EAST', [...reported, plan('operator', 0), done('none')])
    expect(after).toMatchObject({ tier: 'act_first', status: '2 follow-ups unanswered', suggestion: { title: 'Choose a different next step' } })
    expect(after.suggestion?.prefill).toBeUndefined()
    expect(find('EAST', [...reported, followup(1)], day(1)).suggestion?.prefill).toBeUndefined()
  })

  it('is suggested again if the customer answers and then goes quiet twice', () => {
    expect(find('EAST', [...reported, followup(1, true), followup(1), followup(1)], day(1)).suggestion?.prefill).toMatchObject({ owner: 'account_manager' })
  })
})

describe('contact made through a planned action', () => {
  it('counts as contact, so Brook is no longer "never contacted"', () => {
    expect(find('BROOK', [plan('operator', 0), done('replied')])).toMatchObject({ status: 'No payment date agreed', suggestion: { title: 'Ask for a payment date' } })
    expect(find('BROOK', [plan('operator', 0), done('no_answer')])).toMatchObject({ status: '1 follow-up unanswered', suggestion: { title: 'Send a second reminder' } })
    expect(find('BROOK', [plan('operator', 0), done('none')]).status).toBe('Never contacted')
  })

  it('has to be stated, not assumed', () => {
    const { c } = find('BROOK', [plan('operator', 0)])
    expect(Object.keys(validate({ type: 'action_completed', note: 'Spoke to them' }, c, SAMPLE_DAY))).toEqual(['contact'])
    expect(validate({ type: 'action_completed', note: 'Spoke to them', contact: 'replied' }, c, SAMPLE_DAY)).toEqual({})
  })
})

describe('a pending planned action', () => {
  it('survives a follow-up, and the earlier of the two dates brings the invoice back', () => {
    const steps = [plan('account_manager', 2), followup(9)]
    expect(find('ASTER', steps)).toMatchObject({ tier: 'waiting', status: 'Waiting for account manager until Wed 16 Dec 2026' })
    expect(find('ASTER', steps, day(2))).toMatchObject({ tier: 'unblock', status: 'Planned for today, not done' })
    expect(find('ASTER', steps, day(3)).status).toBe('Planned action 1 day late')
  })

  it('does not hide an earlier check-back, and the claim is not called unowned', () => {
    const item = find('ASTER', [plan('account_manager', 9), followup(1)], day(1))
    expect(item).toMatchObject({ tier: 'unblock', suggestion: { form: 'followup_logged' } })
    expect(item.why?.urgency).toContain('The account manager also has an action open until Wed 23 Dec 2026')
  })

  it('survives an update to the same dispute', () => {
    const update: Step = { type: 'dispute_recorded', reason: 'quantities', checked: true, note: 'Signed note is missing' }
    expect(find('ASTER', [plan('account_manager', 2), update])).toMatchObject({ tier: 'waiting', status: 'Waiting for account manager until Wed 16 Dec 2026' })
  })
})

it('a live promise that ends before the next action is what the invoice waits for', () => {
  const item = find('CREST', [plan('operator', 16)])
  expect(item).toMatchObject({ tier: 'waiting', status: 'Promised in 2 days' })
  expect(item.why?.urgency).toContain('Wed 16 Dec 2026')
  expect(find('CREST', [plan('operator', 1)]).status).toBe('Waiting for your planned action until Tue 15 Dec 2026')
})

it('a customer who replied is not described as silent', () => {
  expect(find('BROOK', [followup(3, true)]).status).toBe('Replied, check back on Thu 17 Dec 2026')
  expect(find('BROOK', [followup(3)]).status).toBe('Waiting for reply until Thu 17 Dec 2026')
})

describe('daily slots', () => {
  it('are not used by an invoice that was only waiting', () => {
    const desk = deskWith('CREST', [plan('operator', 3)])
    expect(desk.handledToday).toBe(0)
    expect([...desk.suggestedIds]).toEqual(['EAST', 'DUNE', 'ASTER'])
  })

  it('are used when a waiting invoice starts to need action during the day', () => {
    const dispute: Step = { type: 'dispute_recorded', reason: 'price', checked: true, note: 'Wrong price' }
    expect(deskWith('CREST', [dispute]).handledToday).toBe(0)
    expect(deskWith('CREST', [dispute, plan('account_manager', 2)]).handledToday).toBe(1)
  })
})

describe('saved data', () => {
  const saved = (extra: object) => JSON.stringify({ today: SAMPLE_DAY, events: [...SEED_EVENTS, { id: 'z', invoiceId: 'BROOK', at: SAMPLE_DAY, source: 'operator', ...extra }] })

  it.each([
    ['a note that is not text', { type: 'dispute_resolved', note: {} }],
    ['a junk check-back date', { type: 'followup_logged', channel: 'email', replied: false, note: '', checkBackOn: 'zzz' }],
    ['a plan with no owner', { type: 'action_planned', next: { action: 'Call', dueDate: SAMPLE_DAY } }],
    ['an unknown closing reason', { type: 'closed_without_payment', reason: 'zzz', note: 'Approved' }],
    ['an unknown source', { type: 'dispute_resolved', note: 'Settled', source: 'robot' }],
  ])('is refused with %s', (_, event) => expect(parseSaved(saved(event))).toBeNull())

  it('is refused when the sample facts are missing', () => expect(parseSaved(JSON.stringify({ today: SAMPLE_DAY, events: [] }))).toBeNull())

  it('from the first version, with no contact result, still loads', () => {
    expect(parseSaved(saved({ type: 'action_completed', note: 'Result noted' }))?.events).toHaveLength(SEED_EVENTS.length + 1)
  })
})

describe('wording', () => {
  it('says the minimum length only when something was typed', () => {
    const message = (action: string) => validate({ type: 'action_planned', next: { owner: 'operator', action, dueDate: SAMPLE_DAY } }, find('EAST', []).c, SAMPLE_DAY).action
    expect(message('Call')).toBe('Describe a concrete next action. Use at least 5 characters.')
    expect(message('')).toBe('Describe a concrete next action.')
  })

  it('does not call an old invoice "only" some days overdue', () => {
    expect(find('GROVE', []).why?.urgency).toMatch(/^Only 5 days/)
    expect(find('GROVE', [], day(45)).why?.urgency).toMatch(/^50 days/)
  })
})

describe('two tabs', () => {
  const entry = (id: string, invoiceId: string) => ({ id, invoiceId, at: SAMPLE_DAY, source: 'operator', type: 'promise_recorded', promisedFor: day(3), note: '' }) as CaseEvent
  const withEntries = (...added: CaseEvent[]): Saved => ({ ...freshState(), events: [...SEED_EVENTS, ...added] })
  const a = entry('m1-a', 'EAST')
  const b = entry('m2-b', 'BROOK')

  it('keep both entries, in the same order, whichever tab joins them', () => {
    const joined = withEntries(a, b)
    expect(merge(withEntries(a), withEntries(b))).toEqual(joined)
    expect(merge(withEntries(b), withEntries(a))).toEqual(joined)
  })

  it('do not bring old entries back after one of them resets the data', () => {
    const reset = { ...freshState(), set: 'm3-c' }
    expect(merge(withEntries(a), reset)).toBe(reset)
    expect(merge(reset, withEntries(a))).toBe(reset)
    expect(parseSaved(JSON.stringify(reset))).toEqual(reset)
  })
})
