import { expect, it } from 'vitest'
import { lastUndoable } from '../../src/domain/caseState'
import { addDays } from '../../src/domain/dates'
import { buildDesk } from '../../src/domain/desk'
import { INVOICES, SAMPLE_DAY, SEED_EVENTS } from '../../src/domain/seed'
import type { CaseEvent, Draft } from '../../src/domain/types'
import { blockedReason, validate } from '../../src/domain/validation'
import { parseSaved } from '../../src/storage'

// Random but repeatable histories: every valid sequence of entries has to keep the money rules.
it('money, undo and storage hold over random histories', () => {
  let seed = 7
  const random = (n: number) => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return Math.floor((seed / 0x80000000) * n) }
  const total = INVOICES.reduce((sum, i) => sum + i.amountCents, 0)
  let id = 0

  for (let run = 0; run < 150; run++) {
    let events: CaseEvent[] = SEED_EVENTS
    let today = SAMPLE_DAY
    const desk = (list = events) => buildDesk(INVOICES, list, today)
    for (let step = 0; step < 8; step++) {
      if (random(5) === 0) { today = addDays(today, 1 + random(3)); continue }
      const before = desk()
      const { c } = before.items[random(before.items.length)]!
      const soon = (from = 0) => addDays(today, from + random(5))
      const drafts: Draft[] = [
        { type: 'followup_logged', channel: 'email', replied: random(2) === 0, note: 'Asked for news', checkBackOn: soon(1) },
        { type: 'action_planned', next: { owner: random(2) ? 'operator' : 'account_manager', action: 'Call the buyer', dueDate: soon() } },
        { type: 'action_completed', note: 'Result noted', contact: (['none', 'no_answer', 'replied'] as const)[random(3)] },
        { type: 'promise_recorded', promisedFor: soon(), note: '' },
        { type: 'dispute_recorded', reason: 'price', checked: random(2) === 0, note: 'Wrong price' },
        { type: 'dispute_resolved', note: 'Price confirmed' },
        { type: 'payment_received', receivedOn: today, reference: 'REF-1' },
        { type: 'closed_without_payment', reason: 'credit_note', note: 'Approved' },
      ]
      const allowed = drafts.filter((d) => !blockedReason(c, d.type))
      if (allowed.length === 0) continue
      const draft = allowed[random(allowed.length)]!
      expect(validate(draft, c, today)).toEqual({})
      const add = (list: CaseEvent[], d: Draft) => [...list, { ...d, id: `f${id++}`, invoiceId: c.invoice.id, at: today, source: 'operator' } as CaseEvent]
      events = add(events, draft)

      const { totals, openCents, items } = desk()
      expect(totals.collectible + totals.disputed + totals.promised).toBe(openCents)
      expect(openCents + totals.paid + totals.closed).toBe(total)
      expect(totals.paid - before.totals.paid).toBe(draft.type === 'payment_received' ? c.invoice.amountCents : 0)
      for (const item of items) if (item.suggestion) expect(blockedReason(item.c, item.suggestion.form)).toBeNull()

      const target = lastUndoable(items.find((i) => i.c.invoice.id === c.invoice.id)!.c)!
      const undone = desk(add(events, { type: 'voided', targetId: target.id }))
      const position = (d: typeof before) => d.items.map(({ c: { history, voidedIds, ...state }, ...rest }) => ({ ...rest, state }))
      expect(position(undone)).toEqual(position(before))
      expect(undone.totals).toEqual(before.totals)
      expect(parseSaved(JSON.stringify({ today, events }))).toEqual({ today, events })
    }
  }
})
