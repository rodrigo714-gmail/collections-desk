import { isDate } from './domain/dates'
import { INVOICES, SAMPLE_DAY, SEED_EVENTS } from './domain/seed'
import type { CaseEvent, ISODate } from './domain/types'

export const STORAGE_KEY = 'collections-desk/v1'

export interface Saved {
  today: ISODate
  events: CaseEvent[]
  /** Changes when the whole data set is replaced. Later ids sort higher; missing until the first replacement. */
  set?: string
}

export const freshState = (): Saved => ({ today: SAMPLE_DAY, events: SEED_EVENTS })

type Check = (value: unknown) => boolean
const text: Check = (v) => typeof v === 'string'
const flag: Check = (v) => typeof v === 'boolean'
const date: Check = (v) => typeof v === 'string' && isDate(v)
const oneOf = (...options: unknown[]): Check => (v) => options.includes(v)
const shape = (fields: Record<string, Check>): Check => (v) =>
  typeof v === 'object' && v !== null && Object.entries(fields).every(([key, check]) => check((v as Record<string, unknown>)[key]))
const orNull = (check: Check): Check => (v) => v === null || check(v)

/** Every field the screens read, so damaged data is reported instead of shown as "undefined" or crashing. */
const FIELDS: Record<CaseEvent['type'], Check> = {
  followup_logged: shape({ channel: oneOf(null, 'email', 'phone', 'other'), replied: flag, note: text, checkBackOn: orNull(date) }),
  action_planned: shape({ next: shape({ owner: oneOf('operator', 'account_manager'), action: text, dueDate: date }) }),
  action_completed: shape({ note: text, contact: oneOf(undefined, 'none', 'no_answer', 'replied') }),
  promise_recorded: shape({ promisedFor: date, note: text }),
  dispute_recorded: shape({ reason: oneOf('quantities', 'invoice_details', 'price', 'other'), checked: flag, note: text }),
  dispute_resolved: shape({ note: text }),
  payment_received: shape({ receivedOn: date, reference: text }),
  closed_without_payment: shape({ reason: oneOf('credit_note', 'reissued', 'written_off'), note: text }),
  voided: shape({ targetId: text }),
}
const BASE = shape({ id: text, invoiceId: oneOf(...INVOICES.map((i) => i.id)), at: orNull(date), source: oneOf('sample', 'operator'), type: oneOf(...Object.keys(FIELDS)) })

const isEvent = (value: unknown): value is CaseEvent => BASE(value) && FIELDS[(value as CaseEvent).type](value)

/** Null when the text is not something this version wrote. */
export function parseSaved(raw: string): Saved | null {
  try {
    const data = JSON.parse(raw) as Partial<Saved> | null
    if (!data || typeof data.today !== 'string' || !isDate(data.today)) return null
    if (!Array.isArray(data.events) || !data.events.every(isEvent)) return null
    // Without its sample facts a disputed invoice would look collectible.
    const ids = new Set(data.events.map((e) => e.id))
    if (!SEED_EVENTS.every((e) => ids.has(e.id))) return null
    return { today: data.today, events: data.events, ...(typeof data.set === 'string' && { set: data.set }) }
  } catch {
    return null
  }
}

/**
 * Joins what two tabs know. Browsers pass changes between tabs with a delay, so both can save over each other.
 * Entries are only ever added, so keeping all of them loses nothing, and both tabs reach the same result.
 */
export function merge(ours: Saved, theirs: Saved): Saved {
  if (ours.set !== theirs.set) return (ours.set ?? '') > (theirs.set ?? '') ? ours : theirs
  const known = new Set(theirs.events.map((e) => e.id))
  const missing = ours.events.filter((e) => !known.has(e.id))
  const today = ours.today > theirs.today ? ours.today : theirs.today
  if (missing.length === 0) return today === theirs.today ? theirs : { ...theirs, today }
  // Ids start with the time they were created.
  const added = [...theirs.events, ...missing].filter((e) => e.source === 'operator').sort((a, b) => (a.id < b.id ? -1 : 1))
  return { ...theirs, today, events: [...theirs.events.filter((e) => e.source === 'sample'), ...added] }
}

/** What is saved right now, which another tab may have changed. Null if there is nothing usable. */
export function readSaved(): Saved | null {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    return raw === null ? null : parseSaved(raw)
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
