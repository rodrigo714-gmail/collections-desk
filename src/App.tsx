import { useEffect, useMemo, useRef, useState } from 'react'
import { DemoBar } from './components/DemoBar'
import { Detail } from './components/Detail'
import { Queue } from './components/Queue'
import { Totals } from './components/Totals'
import { buildCase, lastUndoable } from './domain/caseState'
import { buildDesk } from './domain/desk'
import { addDays, formatDate, formatMoney } from './domain/dates'
import { allResolvedExample, INVOICES, SEED_EVENTS } from './domain/seed'
import type { CaseEvent, Draft } from './domain/types'
import { validate } from './domain/validation'
import { freshState, load, merge, parseSaved, readSaved, save, STORAGE_KEY, type Saved } from './storage'

const newId = () => `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`
const idFromHash = () => INVOICES.find((i) => i.id === location.hash.slice(1))?.id ?? null

const DISCARD = 'Discard the entry you have not saved?'
/** Marks a history entry that has the queue right behind it. */
const FROM_QUEUE = { fromQueue: true }

export function App() {
  const [initial] = useState(load)
  const [state, setState] = useState(initial.state)
  /** Same as `state`, but already current between a save and the next render. */
  const current = useRef(state)
  const show = (next: Saved) => { current.current = next; setState(next) }
  const [saveFailed, setSaveFailed] = useState(initial.problem === 'unavailable')
  const [selectedId, setSelectedId] = useState(idFromHash)
  const [message, setMessage] = useState<{ text: string; saved: boolean } | null>(null)
  // Loading a whole new data set clears the queue filters; that and a new day close any open form.
  const [dataSet, setDataSet] = useState(0)
  const [formSession, setFormSession] = useState(0)
  const dirty = useRef(false)
  const status = useRef<HTMLDivElement>(null)

  const desk = useMemo(() => buildDesk(INVOICES, state.events, state.today), [state])
  const selected = desk.items.find((i) => i.c.invoice.id === selectedId) ?? null

  // Browser Back closes the open invoice, and links to an invoice work.
  useEffect(() => {
    const onHash = () => {
      const id = idFromHash()
      if (id === selectedId) return
      if (dirty.current && !window.confirm(DISCARD)) {
        if (id) history.replaceState(null, '', `#${selectedId}`)
        else history.pushState(FROM_QUEUE, '', `#${selectedId}`)
        return
      }
      dirty.current = false
      setSelectedId(id)
      setMessage(null)
    }
    window.addEventListener('hashchange', onHash)
    return () => window.removeEventListener('hashchange', onHash)
  }, [selectedId])

  // The queue is hidden on phones until the invoice closes, so focus can only return to its row now.
  const lastOpen = useRef(selectedId)
  useEffect(() => {
    if (!selectedId && lastOpen.current) document.querySelector<HTMLElement>(`[data-testid="row-${lastOpen.current}"]`)?.focus()
    lastOpen.current = selectedId
  }, [selectedId])

  useEffect(() => {
    const onLeave = (e: BeforeUnloadEvent) => { if (dirty.current) e.preventDefault() }
    window.addEventListener('beforeunload', onLeave)
    return () => window.removeEventListener('beforeunload', onLeave)
  }, [])

  useEffect(() => {
    // Another tab saved. If it had not seen our last entry, its save replaced ours: store both again.
    const onStorage = (e: StorageEvent) => {
      if (e.key !== STORAGE_KEY || !e.newValue) return
      const other = parseSaved(e.newValue)
      if (!other) return
      const both = merge(current.current, other)
      show(both)
      if (both !== other) setSaveFailed(!save(both))
    }
    window.addEventListener('storage', onStorage)
    return () => window.removeEventListener('storage', onStorage)
  }, [])

  useEffect(() => { if (message) status.current?.scrollIntoView({ block: 'nearest' }) }, [message])

  /** Includes anything another tab stored that this one has not drawn yet. */
  const latest = (): Saved => {
    const stored = readSaved()
    return stored ? merge(current.current, stored) : current.current
  }

  function commit(next: Saved, confirmation: string) {
    const ok = save(next)
    show(next)
    setSaveFailed(!ok)
    setMessage(ok ? { text: `Saved. ${confirmation}`, saved: true } : null)
    dirty.current = false
  }

  const hasEntries = state.events.some((e) => e.source === 'operator')
  const replaceAll = () => (!hasEntries && !dirty.current) || window.confirm('This replaces everything recorded in this browser. Continue?')
  const leaveDraft = () => !dirty.current || window.confirm(DISCARD)

  function select(id: string | null) {
    if (id === selectedId || !leaveDraft()) return
    dirty.current = false
    // Leaves through the hash listener above.
    if (!id && history.state?.fromQueue) return history.back()
    setSelectedId(id)
    setMessage(null)
    if (!id) history.replaceState(null, '', location.pathname + location.search)
    else if (selectedId) history.replaceState(history.state, '', `#${id}`)
    else history.pushState(FROM_QUEUE, '', `#${id}`)
  }

  function loadDataSet(next: Saved, confirmation: string) {
    if (!replaceAll()) return
    commit({ ...next, set: newId() }, confirmation)
    setDataSet((n) => n + 1)
    setFormSession((n) => n + 1)
  }

  /** False if another tab changed the invoice so that this entry no longer applies. */
  function record(invoiceId: string, draft: Draft): boolean {
    const base = latest()
    const invoiceNow = buildCase(INVOICES.find((i) => i.id === invoiceId)!, base.events)
    const stale = draft.type === 'voided'
      ? lastUndoable(invoiceNow)?.id !== draft.targetId
      : Object.keys(validate(draft, invoiceNow, base.today)).length > 0
    if (stale) {
      show(base)
      setMessage({ text: `Not saved. ${invoiceNow.invoice.customer} was changed in another tab. Check it and try again.`, saved: false })
      return false
    }
    const event = { ...draft, id: newId(), invoiceId, at: base.today, source: 'operator' } as CaseEvent
    const next = { ...base, events: [...base.events, event] }
    const item = buildDesk(INVOICES, next.events, next.today).items.find((i) => i.c.invoice.id === invoiceId)!
    commit(next, describe(event, item.c.invoice.customer, item.c.invoice.amountCents, item.status))
    return true
  }

  function moveDay(days: number) {
    if (!leaveDraft()) return
    const base = latest()
    const today = addDays(base.today, days)
    commit({ ...base, today }, `Simulated day is now ${formatDate(today)}.`)
    setFormSession((n) => n + 1)
  }

  return (
    <>
      <header className="top">
        <div>
          <h1>Collections desk</h1>
          <p>Pick today’s three follow-ups. Prototype with fictional data.</p>
        </div>
        <DemoBar
          today={state.today}
          onNextDay={() => moveDay(1)}
          onReset={() => loadDataSet(freshState(), 'The six sample invoices are back to their starting point.')}
          onResolveAll={() => loadDataSet({ ...state, events: [...SEED_EVENTS, ...allResolvedExample(state.today)] }, 'Example loaded: all six invoices resolved with invented results.')}
        />
      </header>

      {initial.problem === 'unreadable' && (
        <p className="banner" role="alert">The data saved in this browser could not be read, so the sample invoices were loaded. The old text is kept under “{STORAGE_KEY}/unreadable” in local storage.</p>
      )}
      {saveFailed && (
        <p className="banner" role="alert">This browser did not save the last change. It is visible now but will be lost on reload. Check that site storage is allowed and has space.</p>
      )}

      <Totals desk={desk} />

      <main className={selected ? 'desk has-selection' : 'desk'}>
        <Queue key={dataSet} desk={desk} selectedId={selectedId} onSelect={select} />
        <div className="detail-column">
          <div className={message?.saved === false ? 'saved refused' : 'saved'} role="status" ref={status}>{message?.text}</div>
          {selected
            ? <Detail
                key={selected.c.invoice.id}
                item={selected}
                today={state.today}
                formSession={formSession}
                onRecord={(draft) => record(selected.c.invoice.id, draft)}
                onDirty={(value) => { dirty.current = value }}
                onBack={() => select(null)}
              />
            : <div className="placeholder">
                <h2>Choose an invoice</h2>
                <p>You will see the suggested action, the reasons for it, and what we do not know yet.</p>
              </div>}
        </div>
      </main>
    </>
  )
}

/** The confirmation says what changed and, for anything short of payment, that no cash was recorded. */
function describe(event: CaseEvent, customer: string, amountCents: number, status: string): string {
  const amount = formatMoney(amountCents)
  if (event.type === 'payment_received') return `${amount} from ${customer} recorded as received.`
  if (event.type === 'closed_without_payment') return `${customer} closed without payment. ${amount} leaves the queue and is not counted as cash.`
  return `${customer} is now: ${status}. No payment recorded; ${amount} is still open.`
}
