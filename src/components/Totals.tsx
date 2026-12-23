import { DAILY_PICKS, type Desk } from '../domain/desk'
import { formatMoney } from '../domain/dates'

const PARTS = [
  { key: 'collectible', label: 'Collectible now', hint: 'undisputed, no promise pending' },
  { key: 'disputed', label: 'Disputed', hint: 'on hold until the claim is settled' },
  { key: 'promised', label: 'Promised', hint: 'date not passed, not cash yet' },
] as const

export function Totals({ desk }: { desk: Desk }) {
  const { totals, openCents } = desk
  return (
    <section className="totals" aria-label="Totals">
      <div className="open">
        <p className="figure"><span>Open overdue</span><strong data-testid="total-open">{formatMoney(openCents)}</strong></p>
        {openCents > 0 && (
          <div className="bar" aria-hidden="true">
            {PARTS.filter((p) => totals[p.key] > 0).map((p) => (
              <i key={p.key} className={p.key} style={{ flexGrow: totals[p.key] }} />
            ))}
          </div>
        )}
        <dl>
          {PARTS.map((p) => (
            <div key={p.key}>
              <dt><i className={`swatch ${p.key}`} aria-hidden="true" />{p.label}</dt>
              <dd><strong data-testid={`total-${p.key}`}>{formatMoney(totals[p.key])}</strong><small>{p.hint}</small></dd>
            </div>
          ))}
        </dl>
      </div>
      <div className="results">
        <p className="figure"><span>Cash recorded as received</span><strong data-testid="total-paid">{formatMoney(totals.paid)}</strong></p>
        <p className="figure"><span>Follow-ups completed</span><strong data-testid="followups">{desk.followupsCompleted}</strong></p>
        <p className="figure"><span>Handled today</span><strong data-testid="handled">{Math.min(desk.handledToday, DAILY_PICKS)} of {DAILY_PICKS}</strong></p>
        {totals.closed > 0 && <p className="note">{formatMoney(totals.closed)} closed without payment, not counted as cash.</p>}
      </div>
    </section>
  )
}
