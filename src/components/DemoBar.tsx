import { formatDate } from '../domain/dates'

interface Props { today: string; onNextDay: () => void; onReset: () => void; onResolveAll: () => void }

export function DemoBar({ today, onNextDay, onReset, onResolveAll }: Props) {
  return (
    <section className="demo" aria-label="Demo controls">
      <p>Simulated today <strong data-testid="today">{formatDate(today)}</strong></p>
      <div>
        <button type="button" onClick={onNextDay}>Go to next day</button>
        <button type="button" onClick={onResolveAll}>Show all resolved</button>
        <button type="button" onClick={onReset}>Reset sample data</button>
      </div>
    </section>
  )
}
