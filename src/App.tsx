import { useEffect, useMemo, useRef, useState } from 'react'
import { DemoBar } from './components/DemoBar'
import { Detail } from './components/Detail'
import { Queue } from './components/Queue'
import { Totals } from './components/Totals'
import { buildDesk } from './domain/desk'
import { addDays, formatDate, formatMoney } from './domain/dates'
import { allResolvedExample, INVOICES, SEED_EVENTS } from './domain/seed'
import type { CaseEvent, Draft } from './domain/types'
import { freshState, load, parseSaved, save, STORAGE_KEY, type Saved } from './storage'

const newId = () => `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`
const idFromHash = () => INVOICES.find((i) => i.id === location.hash.slice(1))?.id ?? null

export function App() {
  const [initial] = useState(load)
  const [state, setState] = useState(initial.state)
  const [saveFailed, setSaveFailed] = useState(initial.problem === 'unavailable')
  const [selectedId, setSelectedId] = useState(idFromHash)
  const [message, setMessage] = useState<string | null>(null)
  const dirty = useRef(false)
  const status = useRef<HTMLDivElement>(null)

  const desk = useMemo(() => buildDesk(INVOICES, state.events, state.today), [state])
  const selected = desk.items.find((i) => i.c.invoice.id === selectedId) ?? null

  useEffect(() => {
    const onHash = () => setSelectedId(idFromHash())
    // Another tab saved: show its version instead of overwriting it later.
    const onStorage = (e: StorageEvent) => {
      if (e.key !== STORAGE_KEY || !e.newValue) return
      const other = parseSaved(e.newValue)
      if (other) setState(other)
    }
    window.addEventListener('hashchange', onHash)
    window.addEventListener('storage', onStorage)
    return () => {
      window.removeEventListener('hashchange', onHash)
      window.removeEventListener('storage', onStorage)
    }
  }, [])

  useEffect(() => { if (message) status.current?.scrollIntoView({ block: 'nearest' }) }, [message])

  function commit(next: Saved, confirmation: string) {
    const ok = save(next)
    setState(next)
    setSaveFailed(!ok)
    setMessage(ok ? `Saved. ${confirmation}` : null)
    dirty.current = false
  }

  const hasEntries = state.events.some((e) => e.source === 'operator')
  const replaceAll = () => (!hasEntries && !dirty.current) || window.confirm('This replaces everything recorded in this browser. Continue?')
  const leaveDraft = () => !dirty.current || window.confirm('Discard the entry you have not saved?')

  function select(id: string | null) {
    if (id === selectedId || !leaveDraft()) return
    dirty.current = false
    setSelectedId(id)
    setMessage(null)
    history.replaceState(null, '', id ? `#${id}` : location.pathname + location.search)
  }

  function record(invoiceId: string, draft: Draft) {
    const event = { ...draft, id: newId(), invoiceId, at: state.today, source: 'operator' } as CaseEvent
    const next = { ...state, events: [...state.events, event] }
    const item = buildDesk(INVOICES, next.events, next.today).items.find((i) => i.c.invoice.id === invoiceId)!
    commit(next, describe(event, item.c.invoice.customer, item.c.invoice.amountCents, item.status))
  }

  function moveDay(days: number) {
    if (!leaveDraft()) return
    const today = addDays(state.today, days)
    commit({ ...state, today }, `Simulated day is now ${formatDate(today)}.`)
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
          onReset={() => replaceAll() && commit(freshState(), 'The six sample invoices are back to their starting point.')}
          onResolveAll={() => replaceAll() && commit({ ...state, events: [...SEED_EVENTS, ...allResolvedExample(state.today)] }, 'Example loaded: all six invoices resolved with invented results.')}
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
        <Queue desk={desk} selectedId={selectedId} onSelect={select} />
        <div className="detail-column">
          <div className="saved" role="status" ref={status}>{message}</div>
          {selected
            ? <Detail
                key={selected.c.invoice.id}
                item={selected}
                today={state.today}
                onRecord={(draft) => record(selected.c.invoice.id, draft)}
                onDirty={(value) => { dirty.current = value }}
                onBack={() => {
                  const id = selected.c.invoice.id
                  select(null)
                  // The queue is hidden on phones until the invoice closes.
                  requestAnimationFrame(() => document.querySelector<HTMLElement>(`[data-testid="row-${id}"]`)?.focus())
                }}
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
