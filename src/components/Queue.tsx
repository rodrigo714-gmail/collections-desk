import { useRef, useState } from 'react'
import { DAILY_PICKS, type Desk } from '../domain/desk'
import { formatMoney, plural } from '../domain/dates'
import { isActive, TIERS, type QueueItem } from '../domain/rules'

const FILTERS = [
  { id: 'open', label: 'All open', test: (i: QueueItem) => i.tier !== 'done' },
  { id: 'today', label: 'Needs action', test: isActive },
  { id: 'disputed', label: 'Disputed', test: (i: QueueItem) => i.money === 'disputed' },
  { id: 'waiting', label: 'Waiting', test: (i: QueueItem) => i.tier === 'waiting' },
  { id: 'done', label: 'Resolved', test: (i: QueueItem) => i.tier === 'done' },
] as const

type Sort = 'priority' | 'amount' | 'age'

interface Props { desk: Desk; selectedId: string | null; onSelect: (id: string) => void }

export function Queue({ desk, selectedId, onSelect }: Props) {
  const [filterId, setFilterId] = useState<(typeof FILTERS)[number]['id']>('open')
  const [search, setSearch] = useState('')
  const [sort, setSort] = useState<Sort>('priority')

  const filter = FILTERS.find((f) => f.id === filterId)!
  const query = search.trim().toLowerCase()
  const visible = desk.items.filter((i) => filter.test(i) && i.c.invoice.customer.toLowerCase().includes(query))
  const allDone = desk.items.every((i) => i.tier === 'done')
  const activeCount = desk.items.filter(isActive).length

  if (sort === 'amount') visible.sort((a, b) => b.c.invoice.amountCents - a.c.invoice.amountCents)
  if (sort === 'age') visible.sort((a, b) => b.daysOverdue - a.daysOverdue)

  const row = (item: QueueItem) => (
    <Row key={item.c.invoice.id} item={item} suggested={desk.suggestedIds.has(item.c.invoice.id)} selected={item.c.invoice.id === selectedId} onSelect={onSelect} />
  )
  // Both buttons disappear when used, so the focus moves to the control they changed.
  const searchBox = useRef<HTMLInputElement>(null)
  const filters = useRef<HTMLFieldSetElement>(null)
  const showAll = () => { setFilterId('open'); setSearch(''); searchBox.current?.focus() }
  const showResolved = () => { setFilterId('done'); filters.current?.querySelector<HTMLElement>('[value=done]')?.focus() }

  return (
    <section className="queue" aria-labelledby="queue-title">
      <h2 id="queue-title">Overdue queue</h2>
      <div className="controls">
        <fieldset ref={filters}>
          <legend className="sr-only">Filter by situation</legend>
          {FILTERS.map((f) => (
            <label key={f.id}>
              <input type="radio" name="filter" value={f.id} checked={filterId === f.id} onChange={() => setFilterId(f.id)} />
              <span>{f.label} <b>{desk.items.filter(f.test).length}</b></span>
            </label>
          ))}
        </fieldset>
        <label className="field">Find customer
          <input ref={searchBox} type="search" value={search} onChange={(e) => setSearch(e.target.value)} />
        </label>
        <label className="field">Order by
          <select value={sort} onChange={(e) => setSort(e.target.value as Sort)}>
            <option value="priority">Priority</option>
            <option value="amount">Largest amount</option>
            <option value="age">Oldest</option>
          </select>
        </label>
      </div>

      {!allDone && filterId !== 'done' && !query && <DayNote desk={desk} activeCount={activeCount} />}

      {visible.length === 0 ? (
        allDone && !query && filterId !== 'done'
          ? <div className="empty">
              <h3>Every invoice is resolved</h3>
              <p>{formatMoney(desk.totals.paid)} was recorded as received and {formatMoney(desk.totals.closed)} was closed without payment. There is nothing left to follow up.</p>
              <button type="button" onClick={showResolved}>Review resolved invoices</button>
            </div>
          : <div className="empty">
              <h3>No invoices match</h3>
              <p>{query ? `No customer matching “${search.trim()}” under “${filter.label}”.` : `Nothing is under “${filter.label}” right now.`}</p>
              {(query || filterId !== 'open') && <button type="button" onClick={showAll}>Clear filters</button>}
            </div>
      ) : sort === 'priority' ? (
        TIERS.map((tier) => {
          const items = visible.filter((i) => i.tier === tier.id)
          return items.length > 0 && (
            <section key={tier.id} className={`tier ${tier.id}`} aria-labelledby={`tier-${tier.id}`}>
              <h3 id={`tier-${tier.id}`}>{tier.title}</h3>
              <p>{tier.rule}</p>
              <ul>{items.map(row)}</ul>
            </section>
          )
        })
      ) : (
        <ul>{visible.map(row)}</ul>
      )}
    </section>
  )
}

function DayNote({ desk, activeCount }: { desk: Desk; activeCount: number }) {
  if (activeCount === 0) return <p className="day-note">Nothing needs action today. Everything still open is waiting on a date.</p>
  if (desk.suggestedIds.size === 0) return <p className="day-note">You have handled {DAILY_PICKS} invoices today. The rest can wait until tomorrow.</p>
  return null
}

function Row({ item, suggested, selected, onSelect }: { item: QueueItem; suggested: boolean; selected: boolean; onSelect: (id: string) => void }) {
  const { invoice } = item.c
  return (
    <li>
      <button type="button" className="row" aria-current={selected || undefined} onClick={() => onSelect(invoice.id)} data-testid={`row-${invoice.id}`}>
        <span className="who"><strong>{invoice.customer}</strong>{suggested && <em>Today’s pick</em>}</span>
        <span className="amount">{formatMoney(invoice.amountCents)}</span>
        <span className={`status ${item.money} ${item.tier}`}>{item.status}{item.brokenNote && `, ${item.brokenNote}`}</span>
        <span className="age">{item.tier === 'done' ? '' : `${plural(item.daysOverdue, 'day')} overdue`}</span>
        {item.suggestion && <span className="next">{item.suggestion.title}</span>}
      </button>
    </li>
  )
}
