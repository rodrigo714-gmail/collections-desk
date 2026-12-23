import type { CaseState } from '../domain/caseState'
import { formatDate } from '../domain/dates'
import { CLOSE_LABEL, OWNER_LABEL } from '../domain/rules'
import type { CaseEvent } from '../domain/types'

const CONTACT_LABEL = { none: '', no_answer: ', no answer', replied: ', customer replied' } as const

export const REASON_LABEL = {
  quantities: 'delivered quantities', invoice_details: 'invoice details', price: 'price or terms', other: 'other',
} as const

function describe(e: CaseEvent): { title: string; note?: string } {
  switch (e.type) {
    case 'followup_logged': return { title: `Follow-up${e.channel ? ` by ${e.channel}` : ''}, ${e.replied ? 'customer replied' : 'no answer'}`, note: e.note }
    case 'action_planned': return { title: `Next action set for ${OWNER_LABEL[e.next.owner]}, by ${formatDate(e.next.dueDate)}`, note: e.next.action }
    case 'action_completed': return { title: `Planned action done${CONTACT_LABEL[e.contact ?? 'none']}`, note: e.note }
    case 'promise_recorded': return { title: `Promise to pay on ${formatDate(e.promisedFor)}`, note: e.note }
    case 'dispute_recorded': return { title: `Dispute about ${REASON_LABEL[e.reason]}, ${e.checked ? 'open disagreement' : 'claim not checked'}`, note: e.note }
    case 'dispute_resolved': return { title: 'Dispute settled, full amount stands', note: e.note }
    case 'payment_received': return { title: `Full payment received ${formatDate(e.receivedOn)}`, note: `Reference ${e.reference}` }
    case 'closed_without_payment': return { title: `Closed without payment, ${CLOSE_LABEL[e.reason]}`, note: e.note }
    case 'voided': return { title: 'Previous entry undone' }
  }
}

export function History({ c }: { c: CaseState }) {
  if (c.history.length === 0) return <p className="muted">No contact recorded.</p>
  return (
    <ol className="history">
      {c.history.toReversed().map((e) => {
        const { title, note } = describe(e)
        const undone = c.voidedIds.has(e.id)
        return (
          <li key={e.id} className={undone ? 'undone' : undefined}>
            <span className="when">{e.at ? formatDate(e.at) : 'Date not given'}{e.source === 'sample' && ', sample fact'}{undone && ', undone'}</span>
            <strong>{title}</strong>
            {note && <span>{note}</span>}
          </li>
        )
      })}
    </ol>
  )
}
