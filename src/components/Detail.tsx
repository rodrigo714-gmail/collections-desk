import { useEffect, useRef, useState } from 'react'
import { lastUndoable } from '../domain/caseState'
import { formatDate, formatMoney, plural } from '../domain/dates'
import { OWNER_LABEL, type FormType, type QueueItem } from '../domain/rules'
import type { Draft, ISODate, NextAction } from '../domain/types'
import { blockedReason } from '../domain/validation'
import { ActionForm } from './ActionForm'
import { History } from './History'

interface Props {
  item: QueueItem
  today: ISODate
  /** Changes when an open form no longer applies, such as after moving to another day. */
  formSession: number
  /** False if it could not be saved, so the form stays open. */
  onRecord: (draft: Draft) => boolean
  onDirty: (dirty: boolean) => void
  onBack: () => void
}

const FOLLOW_UP: FormType[] = ['followup_logged', 'action_planned', 'promise_recorded']
const RESOLVE: FormType[] = ['payment_received', 'closed_without_payment']

export function Detail({ item, today, formSession, onRecord, onDirty, onBack }: Props) {
  const { c, suggestion, why } = item
  const { invoice, plan, checkBack } = c
  const [form, setForm] = useState<{ type: FormType; prefill?: NextAction } | null>(null)
  const heading = useRef<HTMLHeadingElement>(null)
  const undoable = lastUndoable(c)

  // Move keyboard and screen reader users to the invoice they opened.
  useEffect(() => { heading.current?.focus({ preventScroll: window.innerWidth > 860 }) }, [])

  useEffect(() => setForm(null), [formSession])

  // Scrolls only if the title is out of view, so the focus is never lost off screen.
  const focusHeading = () => {
    heading.current?.focus({ preventScroll: true })
    heading.current?.scrollIntoView({ block: 'nearest' })
  }
  const close = () => { setForm(null); onDirty(false); requestAnimationFrame(focusHeading) }
  const open = (type: FormType, prefill?: NextAction) => { onDirty(false); setForm({ type, prefill }) }

  const labels: Record<FormType, string> = {
    followup_logged: 'Log a follow-up',
    action_planned: plan || checkBack ? 'Change next action or owner' : 'Set next action or owner',
    action_completed: 'Mark planned action done',
    promise_recorded: c.promisedFor ? 'Record a new promise' : 'Record a payment promise',
    dispute_recorded: c.dispute ? 'Update the dispute' : 'Mark a dispute',
    dispute_resolved: 'Settle the dispute',
    payment_received: 'Mark payment received',
    closed_without_payment: 'Close without payment',
  }

  const choice = (type: FormType) => (
    <button key={type} type="button" onClick={() => open(type)}>{labels[type]}</button>
  )
  const available = (types: FormType[]) => types.filter((t) => !blockedReason(c, t))

  return (
    <article className="detail" aria-labelledby="detail-title">
      <button type="button" className="back" onClick={onBack}>Back to queue</button>
      <header>
        <h2 id="detail-title" tabIndex={-1} ref={heading}>{invoice.customer}</h2>
        <p className="big-amount">{formatMoney(invoice.amountCents)}</p>
        <p className="facts">
          <span className={`status ${item.money} ${item.tier}`} data-testid="detail-status">{item.status}</span>
          {item.brokenNote && <span>{item.brokenNote}</span>}
          <span>Due {formatDate(invoice.dueDate)}{!c.settled && `, ${plural(item.daysOverdue, 'day')} overdue`}</span>
        </p>
      </header>

      {plan && (
        <section className="next-action" aria-label="Next action">
          <h3>Next action, not done yet</h3>
          <p>{plan.action}</p>
          <p className="muted">{OWNER_LABEL[plan.owner]}, by {formatDate(plan.dueDate)}</p>
        </section>
      )}

      {checkBack && (
        <section className="next-action" aria-label="Check back">
          <h3>{checkBack.replied ? 'Customer replied, no payment date yet' : 'Follow-up sent, waiting for a reply'}</h3>
          <p>{checkBack.replied ? 'Check for a payment or a date' : 'Check for a reply or payment'}</p>
          <p className="muted">{OWNER_LABEL.operator}, by {formatDate(checkBack.on)}</p>
        </section>
      )}

      {why && (
        <section className="suggestion" aria-label="Suggested action">
          <h3>{suggestion ? suggestion.title : 'No action today'}</h3>
          <dl>
            <div><dt>Can we collect it?</dt><dd>{why.recoverability}</dd></div>
            <div><dt>Why now?</dt><dd>{why.urgency}</dd></div>
            <div><dt>Customer relationship</dt><dd>{why.relationship}</dd></div>
          </dl>
          {suggestion && form === null && (
            <button type="button" className="primary" onClick={() => open(suggestion.form, suggestion.prefill)}>
              {labels[suggestion.form]}
            </button>
          )}
        </section>
      )}

      {form ? (
        <ActionForm
          key={form.type}
          type={form.type}
          title={labels[form.type]}
          prefill={form.prefill}
          c={c}
          today={today}
          onDirty={() => onDirty(true)}
          onCancel={close}
          onSubmit={(draft) => { if (onRecord(draft)) close() }}
        />
      ) : !c.settled && (
        <section className="choices" aria-label="All actions">
          <h3>{suggestion ? 'Or do something else' : 'Other actions'}</h3>
          <div role="group" aria-label="Follow up">{available(FOLLOW_UP).map(choice)}</div>
          <div role="group" aria-label="Dispute and planned work">{available(['action_completed', 'dispute_recorded', 'dispute_resolved']).map(choice)}</div>
          <div role="group" aria-label="Resolve the invoice">{available(RESOLVE).map(choice)}</div>
          {c.dispute && <p className="muted">A payment promise cannot be recorded while the dispute is open.</p>}
        </section>
      )}

      {!c.settled && (
        <section>
          <h3>What we do not know</h3>
          <p className="muted">From the original sample. Notes you add appear in the history.</p>
          <ul className="unknowns">{invoice.unknowns.map((u) => <li key={u}>{u}</li>)}</ul>
        </section>
      )}

      <section>
        <h3>History</h3>
        <History c={c} />
        {undoable && form === null && (
          <button type="button" onClick={() => { onRecord({ type: 'voided', targetId: undoable.id }); requestAnimationFrame(focusHeading) }}>Undo last entry</button>
        )}
      </section>
    </article>
  )
}
