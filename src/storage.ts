import { isDate } from './domain/dates'
import { INVOICES, SAMPLE_DAY, SEED_EVENTS } from './domain/seed'
import type { CaseEvent, ISODate } from './domain/types'

export const STORAGE_KEY = 'collections-desk/v1'

export interface Saved { today: ISODate; events: CaseEvent[] }

export const freshState = (): Saved => ({ today: SAMPLE_DAY, events: SEED_EVENTS })

const REQUIRED_DATES: Partial<Record<CaseEvent['type'], string>> = { promise_recorded: 'promisedFor', payment_received: 'receivedOn' }
const KNOWN_TYPES = new Set<string>([
  'followup_logged', 'action_planned', 'action_completed', 'promise_recorded', 'dispute_recorded',
  'dispute_resolved', 'payment_received', 'closed_without_payment', 'voided',
])

function isEvent(value: unknown): value is CaseEvent {
  if (typeof value !== 'object' || value === null) return false
  const e = value as Record<string, unknown>
  const dateField = REQUIRED_DATES[e.type as CaseEvent['type']]
  return (
    typeof e.id === 'string' &&
    INVOICES.some((i) => i.id === e.invoiceId) &&
    KNOWN_TYPES.has(e.type as string) &&
    (e.at === null || (typeof e.at === 'string' && isDate(e.at))) &&
    (!dateField || (typeof e[dateField] === 'string' && isDate(e[dateField] as string))) &&
    (e.type !== 'action_planned' || isDate(String((e.next as { dueDate?: unknown } | undefined)?.dueDate)))
  )
}

/** Null when the text is not something this version wrote. */
export function parseSaved(raw: string): Saved | null {
  try {
    const data = JSON.parse(raw) as Partial<Saved> | null
    if (!data || typeof data.today !== 'string' || !isDate(data.today)) return null
    if (!Array.isArray(data.events) || !data.events.every(isEvent)) return null
    return { today: data.today, events: data.events }
  } catch {
    return null
  }
}

export type LoadResult = { state: Saved; problem: 'unreadable' | 'unavailable' | null }

export function load(): LoadResult {
  let raw: string | null
  try {
    raw = localStorage.getItem(STORAGE_KEY)
  } catch {
    return { state: freshState(), problem: 'unavailable' }
  }
  if (raw === null) return { state: freshState(), problem: null }
  const state = parseSaved(raw)
  if (state) return { state, problem: null }
  // Keep the unreadable text aside: the next save would overwrite it.
  try { localStorage.setItem(`${STORAGE_KEY}/unreadable`, raw) } catch { /* nothing else to try */ }
  return { state: freshState(), problem: 'unreadable' }
}

/** True only if the browser gives back exactly what was written. */
export function save(state: Saved): boolean {
  try {
    const raw = JSON.stringify(state)
    localStorage.setItem(STORAGE_KEY, raw)
    return localStorage.getItem(STORAGE_KEY) === raw
  } catch {
    return false
  }
}
