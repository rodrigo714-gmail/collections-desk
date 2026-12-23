import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react'
import type { CaseState } from '../domain/caseState'
import { addDays, addWorkdays, formatMoney } from '../domain/dates'
import { OWNER_LABEL, type FormType } from '../domain/rules'
import type { Channel, CloseReason, ContactResult, DisputeReason, Draft, ISODate, NextAction, Owner } from '../domain/types'
import { MAX_DAYS_AWAY, validate, type Errors } from '../domain/validation'
import { REASON_LABEL } from './History'

interface Props {
  type: FormType
  title: string
  prefill?: NextAction
  c: CaseState
  today: ISODate
  onDirty: () => void
  onCancel: () => void
  onSubmit: (draft: Draft) => void
}

const HELP: Record<FormType, string> = {
  followup_logged: 'For contact that already happened. It does not count as payment.',
  action_planned: 'Work still to be done. The invoice comes back to the queue on the date you choose.',
  action_completed: 'Record the result. The invoice stays open.',
  promise_recorded: 'The invoice waits until the end of that day. If still unpaid, it becomes a broken promise.',
  dispute_recorded: 'The full amount leaves collectible cash until the dispute is settled.',
  dispute_resolved: 'Use this when the full invoice stands. If the amount must change, close it and reissue.',
  payment_received: 'Only for the full amount, already confirmed in the bank. This prototype does not handle partial payments; plan a next action for those.',
  closed_without_payment: 'The invoice leaves the queue. It is never counted as cash received.',
}

/** No default: a preselected reason or channel would record something nobody said. */
const CHOOSE = <option value="" disabled>Choose…</option>

export function ActionForm({ type, title, prefill, c, today, onDirty, onCancel, onSubmit }: Props) {
  const form = useRef<HTMLFormElement>(null)
  const [errors, setErrors] = useState<Errors>({})
  const [replied, setReplied] = useState(false)
  const [owner, setOwner] = useState<Owner>(prefill?.owner ?? 'operator')
  const amount = formatMoney(c.invoice.amountCents)
  const dropsPlan = type === 'promise_recorded' || type === 'dispute_resolved' || (type === 'dispute_recorded' && !c.dispute)

  useEffect(() => {
    form.current?.querySelector<HTMLElement>('input:not([type=radio]), select, textarea, input')?.focus({ preventScroll: true })
    form.current?.scrollIntoView({ block: 'nearest' })
  }, [])

  function submit(event: FormEvent) {
    event.preventDefault()
    const data = new FormData(form.current!)
    const get = (name: string) => String(data.get(name) ?? '').trim()
    const draft = readDraft(type, get)
    const found = validate(draft, c, today)
    if (type === 'payment_received' && !data.has('confirmed')) found.confirmed = `Confirm that the full ${amount} arrived.`
    // The browser reports an impossible date such as 31 February as an empty value.
    for (const input of form.current!.querySelectorAll<HTMLInputElement>('input[type=date]')) {
      if (input.validity.badInput) found[input.name] = 'Enter a real calendar date.'
    }
    setErrors(found)
    const first = Object.keys(found)[0]
    if (first) form.current!.querySelector<HTMLElement>(`[name="${first}"]`)?.focus()
    else onSubmit(draft)
  }

  const field = (name: string, label: string, control: (props: { id: string; name: string; 'aria-invalid'?: true; 'aria-describedby'?: string }) => ReactNode) => {
    const error = errors[name]
    return (
      <div className="field">
        <label htmlFor={`f-${name}`}>{label}</label>
        {control({ id: `f-${name}`, name, ...(error && { 'aria-invalid': true as const, 'aria-describedby': `e-${name}` }) })}
        {error && <p className="error" id={`e-${name}`}>{error}</p>}
      </div>
    )
  }
  const noteField = (label: string) => field('note', label, (p) => <textarea {...p} rows={2} />)
  const futureDate = (name: string, label: string, min: ISODate, value?: ISODate) =>
    field(name, label, (p) => <input {...p} type="date" min={min} max={addDays(today, MAX_DAYS_AWAY)} defaultValue={value} />)

  return (
    <form ref={form} className="action-form" noValidate onSubmit={submit} onChange={onDirty} aria-labelledby="form-title">
      <h3 id="form-title">{title}</h3>
      <p className="muted">{HELP[type]}</p>
      {type === 'followup_logged' && c.dispute && <p className="warning">This invoice is disputed, so do not send a payment reminder. Log only contact about the claim.</p>}
      {type === 'followup_logged' && c.plan && <p className="warning">This does not finish the planned action: “{c.plan.action}”. It stays open until you mark it done.</p>}
      {dropsPlan && c.plan && <p className="warning">Saving this also drops the planned action: “{c.plan.action}”.</p>}
      {errors.form && <p className="error" role="alert">{errors.form}</p>}
      {Object.keys(errors).length > 0 && !errors.form && <p className="error" role="alert">Nothing was saved. Fix the marked fields.</p>}

      {type === 'followup_logged' && <>
        {field('channel', 'Channel', (p) => <select {...p} defaultValue="">{CHOOSE}<option value="email">Email</option><option value="phone">Phone</option><option value="other">Other</option></select>)}
        <fieldset className="radios">
          <legend>What happened?</legend>
          <label><input type="radio" name="replied" value="no" checked={!replied} onChange={() => setReplied(false)} /> Sent or called, no answer yet</label>
          <label><input type="radio" name="replied" value="yes" checked={replied} onChange={() => setReplied(true)} /> They replied, but gave no payment date</label>
        </fieldset>
        <p className="muted">If they gave a date or contested the invoice, cancel and record a promise or a dispute instead.</p>
        {noteField(replied ? 'What did they say?' : 'Note (optional)')}
        {futureDate('checkBackOn', 'Check back on', addDays(today, 1), addWorkdays(today, 3))}
      </>}

      {type === 'action_planned' && <>
        {field('owner', 'Owner', (p) => (
          <select {...p} value={owner} onChange={(e) => setOwner(e.target.value as Owner)}>
            {Object.entries(OWNER_LABEL).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
          </select>
        ))}
        {owner === 'account_manager' && (
          <p className="muted">
            {c.invoice.accountManagerAvailable
              ? 'An account manager is available for this customer. '
              : 'We do not know if an account manager is available for this customer. Confirm before relying on this. '}
            Nothing is sent: the handover is only recorded here.
          </p>
        )}
        {field('action', 'Next action', (p) => <textarea {...p} rows={3} defaultValue={prefill?.action} />)}
        {futureDate('dueDate', 'Do it by', today, prefill?.dueDate ?? today)}
      </>}

      {type === 'action_completed' && <>
        {field('contact', 'Did anyone reach the customer?', (p) => <select {...p} defaultValue="">{CHOOSE}<option value="none">No contact, internal work only</option><option value="no_answer">Tried, no answer</option><option value="replied">Yes, they replied</option></select>)}
        {noteField('What was the result?')}
      </>}

      {type === 'promise_recorded' && <>
        {futureDate('promisedFor', 'Customer will pay on', today)}
        {noteField('Who promised, and how? (optional)')}
      </>}

      {type === 'dispute_recorded' && <>
        {field('reason', 'About', (p) => (
          <select {...p} defaultValue={c.dispute?.reason ?? ''}>
            {CHOOSE}
            {Object.entries(REASON_LABEL).map(([value, label]) => <option key={value} value={value}>{label[0]!.toUpperCase() + label.slice(1)}</option>)}
          </select>
        ))}
        <fieldset className="radios">
          <legend>What do we know?</legend>
          <label><input type="radio" name="checked" value="no" defaultChecked={!c.dispute?.checked} /> Only the customer’s claim. Nobody has checked it</label>
          <label><input type="radio" name="checked" value="yes" defaultChecked={c.dispute?.checked} /> A known disagreement that someone must settle</label>
        </fieldset>
        {noteField('What does the customer dispute?')}
      </>}

      {type === 'dispute_resolved' && noteField('How was it settled?')}

      {type === 'payment_received' && <>
        {field('receivedOn', 'Received on', (p) => <input {...p} type="date" max={today} defaultValue={today} />)}
        {field('reference', 'Bank or remittance reference', (p) => <input {...p} type="text" autoComplete="off" />)}
        <div className="field">
          <label className="check">
            <input type="checkbox" name="confirmed" aria-invalid={errors.confirmed ? true : undefined} aria-describedby={errors.confirmed ? 'e-confirmed' : undefined} />
            The full {amount} arrived
          </label>
          {errors.confirmed && <p className="error" id="e-confirmed">{errors.confirmed}</p>}
        </div>
      </>}

      {type === 'closed_without_payment' && <>
        {field('reason', 'Reason', (p) => <select {...p} defaultValue="">{CHOOSE}<option value="credit_note">Credit note issued</option><option value="reissued">Cancelled and reissued</option><option value="written_off">Written off by finance</option></select>)}
        {noteField('Who approved it, and why?')}
      </>}

      <div className="form-buttons">
        <button type="submit" className="primary">Save</button>
        <button type="button" onClick={onCancel}>Cancel</button>
      </div>
    </form>
  )
}

function readDraft(type: FormType, get: (name: string) => string): Draft {
  switch (type) {
    case 'followup_logged': return { type, channel: get('channel') as Channel, replied: get('replied') === 'yes', note: get('note'), checkBackOn: get('checkBackOn') || null }
    case 'action_planned': return { type, next: { owner: get('owner') as Owner, action: get('action'), dueDate: get('dueDate') } }
    case 'promise_recorded': return { type, promisedFor: get('promisedFor'), note: get('note') }
    case 'dispute_recorded': return { type, reason: get('reason') as DisputeReason, checked: get('checked') === 'yes', note: get('note') }
    case 'payment_received': return { type, receivedOn: get('receivedOn'), reference: get('reference') }
    case 'closed_without_payment': return { type, reason: get('reason') as CloseReason, note: get('note') }
    case 'action_completed': return { type, contact: (get('contact') || undefined) as ContactResult | undefined, note: get('note') }
    case 'dispute_resolved': return { type, note: get('note') }
  }
}
