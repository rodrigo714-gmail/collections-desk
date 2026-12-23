import { describe, expect, it } from 'vitest'
import { buildCase, lastUndoable } from '../../src/domain/caseState'
import { addDays, addWorkdays, isDate } from '../../src/domain/dates'
import { buildDesk } from '../../src/domain/desk'
import { assess } from '../../src/domain/rules'
import { INVOICES, SAMPLE_DAY, SEED_EVENTS } from '../../src/domain/seed'
import type { CaseEvent, Draft } from '../../src/domain/types'

let n = 0
const event = (invoiceId: string, draft: Draft, at = SAMPLE_DAY) =>
  ({ ...draft, id: `t${n++}`, invoiceId, at, source: 'operator' }) as CaseEvent
const desk = (extra: CaseEvent[] = [], today = SAMPLE_DAY) => buildDesk(INVOICES, [...SEED_EVENTS, ...extra], today)
const find = (id: string, extra: CaseEvent[] = [], today = SAMPLE_DAY) => desk(extra, today).items.find((i) => i.c.invoice.id === id)!
const order = (extra: CaseEvent[] = [], today = SAMPLE_DAY) => desk(extra, today).items.map((i) => i.c.invoice.customer)

const day = (d: number) => addDays(SAMPLE_DAY, d)
const pay = (id: string) => event(id, { type: 'payment_received', receivedOn: SAMPLE_DAY, reference: 'REF-1' })
const unanswered = (id: string, checkBackOn: string) => event(id, { type: 'followup_logged', channel: 'email', replied: false, note: '', checkBackOn })
const route = (id: string, dueDate: string) => event(id, { type: 'action_planned', next: { owner: 'account_manager', action: 'Check delivery record', dueDate } })

describe('starting queue', () => {
  it('matches the brief', () => {
    expect(desk().items.map((i) => [i.c.invoice.customer, i.c.invoice.amountCents / 100, i.daysOverdue, i.tier])).toEqual([
      ['East', 9000, 60, 'act_first'],
      ['Dune', 3500, 30, 'act_first'],
      ['Aster', 12000, 45, 'unblock'],
      ['Grove', 2400, 5, 'unblock'],
      ['Brook', 1800, 10, 'routine'],
      ['Crest', 6000, 20, 'waiting'],
    ])
    expect([...desk().suggestedIds]).toEqual(['EAST', 'DUNE', 'ASTER'])
  })

  it('splits open money without overlap and starts with no cash', () => {
    const { totals, openCents } = desk()
    expect(totals).toEqual({ collectible: 1_430_000, disputed: 1_440_000, promised: 600_000, paid: 0, closed: 0 })
    expect(openCents).toBe(3_470_000)
  })

  it('gives Aster and Brook different actions', () => {
    expect(find('ASTER').suggestion).toMatchObject({ form: 'action_planned', prefill: { owner: 'account_manager' } })
    expect(find('BROOK').suggestion).toMatchObject({ form: 'followup_logged' })
  })

  it('checks Grove’s unverified claim before escalating it', () => {
    expect(find('GROVE').suggestion).toMatchObject({ prefill: { owner: 'operator' } })
  })
})

describe('promises', () => {
  it.each([[0, 'promised', 'waiting'], [2, 'promised', 'waiting'], [3, 'collectible', 'act_first']])(
    'Crest on day +%i is %s', (offset, money, tier) => {
      expect(find('CREST', [], day(offset))).toMatchObject({ money, tier })
    })

  it('a new promise replaces a broken one and is still not cash', () => {
    const extra = [event('DUNE', { type: 'promise_recorded', promisedFor: day(4), note: '' })]
    expect(find('DUNE', extra)).toMatchObject({ money: 'promised', tier: 'waiting' })
    expect(desk(extra).totals.paid).toBe(0)
    expect(desk(extra).openCents).toBe(3_470_000)
  })

  it('does not revive an old promise after a dispute is settled', () => {
    const extra = [
      event('CREST', { type: 'dispute_recorded', reason: 'price', checked: true, note: 'Wrong price' }),
      event('CREST', { type: 'dispute_resolved', note: 'Price confirmed' }),
    ]
    expect(find('CREST', extra)).toMatchObject({ money: 'collectible', status: 'No payment date agreed' })
  })

  it('a later next action does not hide a promise that breaks meanwhile', () => {
    const extra = [route('CREST', day(10))]
    expect(find('CREST', extra, day(2)).tier).toBe('waiting')
    expect(find('CREST', extra, day(3))).toMatchObject({ tier: 'act_first', status: 'Promise broken 1 day ago' })
    // Dune's promise was already broken when this check-back was set, so it does wait.
    expect(find('DUNE', [unanswered('DUNE', day(3))], day(1)).tier).toBe('waiting')
  })

  it('a plan due today on an unbroken promise is not treated as a slipped promise', () => {
    expect(find('CREST', [route('CREST', SAMPLE_DAY)])).toMatchObject({ money: 'promised', tier: 'routine' })
  })
})

describe('follow-ups', () => {
  it('waits until the check-back date, then returns', () => {
    const extra = [unanswered('BROOK', day(3))]
    expect(find('BROOK', extra, day(2)).tier).toBe('waiting')
    expect(find('BROOK', extra, day(3))).toMatchObject({ tier: 'routine', status: '1 follow-up unanswered' })
  })

  it('escalates at the second unanswered follow-up, not the first', () => {
    const one = [unanswered('BROOK', day(1))]
    const two = [...one, unanswered('BROOK', day(2))]
    expect(find('BROOK', one, day(2)).suggestion?.form).toBe('followup_logged')
    expect(find('BROOK', two, day(2))).toMatchObject({ tier: 'act_first', suggestion: { form: 'action_planned' } })
  })

  it('counts done work, not planned work', () => {
    const planned = [route('ASTER', day(2))]
    expect(desk(planned).followupsCompleted).toBe(0)
    expect(desk([...planned, event('ASTER', { type: 'action_completed', note: 'Delivery note found' })]).followupsCompleted).toBe(1)
  })

  it('raises a planned action once its date has passed', () => {
    const extra = [route('ASTER', day(2))]
    expect(find('ASTER', extra, day(1)).tier).toBe('waiting')
    expect(find('ASTER', extra, day(2)).tier).toBe('unblock')
    expect(find('ASTER', extra, day(3))).toMatchObject({ tier: 'act_first', status: 'Planned action 1 day late' })
  })

  it('does not suggest escalating again once the account manager has reported', () => {
    const extra = [route('EAST', day(2)), event('EAST', { type: 'action_completed', note: 'New contact found' })]
    expect(find('EAST', extra)).toMatchObject({ status: 'Account manager reported back', tier: 'act_first' })
    expect(find('EAST', extra).suggestion?.prefill).toBeUndefined()
    expect(find('EAST', [...extra, unanswered('EAST', day(1))], day(1)).status).toBe('3 follow-ups unanswered')
  })

  it('finishing dispute work does not settle the dispute', () => {
    const extra = [route('ASTER', day(2)), event('ASTER', { type: 'action_completed', note: 'Delivery note found' })]
    expect(find('ASTER', extra)).toMatchObject({ money: 'disputed', suggestion: { form: 'dispute_resolved' } })
  })
})

describe('age boundary', () => {
  it('moves uncommitted collectible money up at 30 days, not 29', () => {
    expect(find('BROOK', [], day(19))).toMatchObject({ daysOverdue: 29, tier: 'routine' })
    expect(find('BROOK', [], day(20))).toMatchObject({ daysOverdue: 30, tier: 'act_first' })
  })
})

describe('resolving', () => {
  it('payment moves the amount from open to cash and takes it out of the picks', () => {
    const d = desk([pay('EAST')])
    expect(d.totals.paid).toBe(900_000)
    expect(d.openCents).toBe(2_570_000)
    expect(d.suggestedIds.has('EAST')).toBe(false)
    expect(d.handledToday).toBe(1)
    expect(d.suggestedIds.size).toBe(2)
  })

  it('closing without payment is never cash', () => {
    const d = desk([event('ASTER', { type: 'closed_without_payment', reason: 'credit_note', note: 'Approved' })])
    expect(d.totals).toMatchObject({ paid: 0, closed: 1_200_000 })
  })

  it('undo restores the exact earlier position but keeps the entry in history', () => {
    const paid = pay('EAST')
    const extra = [paid, event('EAST', { type: 'voided', targetId: paid.id })]
    expect(order(extra)).toEqual(order())
    expect(desk(extra).totals.paid).toBe(0)
    const c = buildCase(INVOICES[4]!, [...SEED_EVENTS, ...extra])
    expect(c.history).toHaveLength(4)
    expect(lastUndoable(c)).toBeNull()
  })

  it('handles an empty day and a fully resolved queue', () => {
    const d = desk(INVOICES.map((i) => pay(i.id)))
    expect(d.openCents).toBe(0)
    expect(d.suggestedIds.size).toBe(0)
    expect(d.items.every((i) => i.tier === 'done')).toBe(true)
  })

  it('stops suggesting after three handled invoices', () => {
    const d = desk([pay('EAST'), unanswered('DUNE', day(3)), route('ASTER', day(2))])
    expect(d.handledToday).toBe(3)
    expect(d.suggestedIds.size).toBe(0)
  })
})

it('every open case explains itself', () => {
  for (const { c } of desk().items) {
    const { why } = assess(c, SAMPLE_DAY)
    expect(Object.values(why!).every((text) => text.length > 20)).toBe(true)
  }
})

it('date helpers reject impossible days and skip weekends', () => {
  expect(isDate('2026-02-31')).toBe(false)
  expect(isDate('14/12/2026')).toBe(false)
  expect(addDays('2026-12-31', 1)).toBe('2027-01-01')
  expect(addWorkdays('2026-12-18', 1)).toBe('2026-12-21') // Friday to Monday
})
