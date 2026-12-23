import { describe, expect, it } from 'vitest'
import { addDays } from '../../src/domain/dates'
import { buildDesk } from '../../src/domain/desk'
import { SAMPLE_DAY as today } from '../../src/domain/seed'
import type { CaseEvent, Invoice } from '../../src/domain/types'
import { ORDER_CASES, PRIORITY_CASES, type PriorityCase } from './priority-cases'

const day = (offset: number) => addDays(today, offset)
const queue = (...cases: { id: string; amount: number; situation: PriorityCase }[]) => buildDesk(
  cases.map(({ id, amount, situation }): Invoice => ({ id, customer: id, amountCents: amount * 100, dueDate: day(-situation.overdue), accountManagerAvailable: null, unknowns: [] })),
  cases.flatMap(({ id, situation }) => (situation.history ?? []).map(([at, entry], i) => ({ ...entry(day), id: `${id}${i}`, invoiceId: id, at: day(at), source: 'operator' }) as CaseEvent)),
  today,
).items

describe('what the operator is told', () => {
  it.each(PRIORITY_CASES)('$name', (situation) => {
    const item = queue({ id: 'X', amount: 1000, situation })[0]!
    expect({ group: item.tier, action: item.suggestion?.form ?? null, owner: item.suggestion?.prefill?.owner, broken: item.brokenNote ?? undefined })
      .toEqual({ group: situation.group, action: situation.action, owner: situation.owner, broken: situation.broken })
  })
})

describe('what goes first', () => {
  const named = (name: string) => PRIORITY_CASES.find((c) => c.name === name)!
  it.each(ORDER_CASES)('$because', ({ first, second }) => {
    // The later id wins ties, so the order cannot come from the ids.
    const items = queue({ id: 'A', amount: second[0], situation: named(second[1]) }, { id: 'B', amount: first[0], situation: named(first[1]) })
    expect(items.map((i) => i.c.invoice.id)).toEqual(['B', 'A'])
  })
})
