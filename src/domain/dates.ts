import type { ISODate } from './types'

const DAY = 86_400_000

/** Epoch ms for a real calendar day, or null for junk such as 2026-02-31. */
function parse(date: string): number | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return null
  const ms = Date.parse(`${date}T00:00:00Z`)
  return Number.isNaN(ms) || new Date(ms).toISOString().slice(0, 10) !== date ? null : ms
}

export const isDate = (date: string): boolean => parse(date) !== null

export function addDays(date: ISODate, days: number): ISODate {
  return new Date(parse(date)! + days * DAY).toISOString().slice(0, 10)
}

/** Skips Saturdays and Sundays. Public holidays are not modelled. */
export function addWorkdays(date: ISODate, days: number): ISODate {
  let result = date
  for (let left = days; left > 0; ) {
    result = addDays(result, 1)
    const weekday = new Date(parse(result)!).getUTCDay()
    if (weekday !== 0 && weekday !== 6) left--
  }
  return result
}

/** Whole days from `from` to `to`; positive when `to` is later. */
export const daysBetween = (from: ISODate, to: ISODate): number => (parse(to)! - parse(from)!) / DAY

const format = new Intl.DateTimeFormat('en-GB', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' })
export const formatDate = (date: ISODate): string => format.format(parse(date)!).replace(',', '')

const usd = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', minimumFractionDigits: 0 })
export const formatMoney = (cents: number): string => usd.format(cents / 100)

export const plural = (n: number, noun: string): string => `${n} ${noun}${n === 1 ? '' : 's'}`
