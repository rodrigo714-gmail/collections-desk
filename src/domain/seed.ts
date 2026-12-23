import { addDays } from './dates'
import type { CaseEvent, Invoice, ISODate } from './types'

/** Fixed so that every reviewer sees the same queue. The app can move it forward. */
export const SAMPLE_DAY: ISODate = '2026-12-14'

const overdue = (days: number) => addDays(SAMPLE_DAY, -days)

export const INVOICES: Invoice[] = [
  {
    id: 'ASTER', customer: 'Aster', amountCents: 1_200_000, dueDate: overdue(45), accountManagerAvailable: null,
    unknowns: [
      'How much of the $12,000 is in dispute. The whole amount is held back until we know.',
      'Whether there is delivery evidence, such as a signed delivery note.',
      'Whether an account manager is available.',
    ],
  },
  {
    id: 'BROOK', customer: 'Brook', amountCents: 180_000, dueDate: overdue(10), accountManagerAvailable: null,
    unknowns: ['Whether Brook received the invoice. Nobody has contacted them yet.'],
  },
  {
    id: 'CREST', customer: 'Crest', amountCents: 600_000, dueDate: overdue(20), accountManagerAvailable: null,
    unknowns: ['Who at Crest made the promise, and on what day.'],
  },
  {
    id: 'DUNE', customer: 'Dune', amountCents: 350_000, dueDate: overdue(30), accountManagerAvailable: null,
    unknowns: ['Why the promised payment did not arrive.'],
  },
  {
    id: 'EAST', customer: 'East', amountCents: 900_000, dueDate: overdue(60), accountManagerAvailable: true,
    unknowns: ['Why East has not answered. The contact details may be wrong.', 'The dates and channels of the two follow-ups.'],
  },
  {
    id: 'GROVE', customer: 'Grove', amountCents: 240_000, dueDate: overdue(5), accountManagerAvailable: null,
    unknowns: ['Which invoice details are said to be wrong.', 'Whether the claim is right. Nobody has checked it.'],
  },
]

const sample = { at: null, source: 'sample' } as const

export const SEED_EVENTS: CaseEvent[] = [
  { ...sample, id: 's1', invoiceId: 'ASTER', type: 'dispute_recorded', reason: 'quantities', checked: true, note: 'Dispute over delivered quantities, unresolved.' },
  { ...sample, id: 's2', invoiceId: 'CREST', type: 'promise_recorded', promisedFor: addDays(SAMPLE_DAY, 2), note: 'Customer promised payment.' },
  { ...sample, id: 's3', invoiceId: 'DUNE', type: 'promise_recorded', promisedFor: addDays(SAMPLE_DAY, -5), note: 'Customer promised payment.' },
  { ...sample, id: 's4', invoiceId: 'EAST', type: 'followup_logged', channel: null, replied: false, note: 'First follow-up, no answer.', checkBackOn: null },
  { ...sample, id: 's5', invoiceId: 'EAST', type: 'followup_logged', channel: null, replied: false, note: 'Second follow-up, no answer.', checkBackOn: null },
  { ...sample, id: 's6', invoiceId: 'GROVE', type: 'dispute_recorded', reason: 'invoice_details', checked: false, note: 'Customer says the invoice details are wrong.' },
]

/** Demo shortcut to the finished queue. These payments are invented, like everything else here. */
export function allResolvedExample(today: ISODate): CaseEvent[] {
  return INVOICES.map((invoice, i) => {
    const base = { id: `demo${i}`, invoiceId: invoice.id, at: today, source: 'operator' } as const
    return invoice.id === 'ASTER'
      ? { ...base, type: 'closed_without_payment', reason: 'credit_note', note: 'Demo example: full credit agreed.' }
      : { ...base, type: 'payment_received', receivedOn: today, reference: `DEMO-${i + 1}` }
  })
}
