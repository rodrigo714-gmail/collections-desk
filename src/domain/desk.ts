import { buildCase, type CaseState } from './caseState'
import { assess, comparePriority, isActive, type MoneyState, type QueueItem } from './rules'
import type { CaseEvent, Invoice, ISODate } from './types'

export const DAILY_PICKS = 3

export interface Desk {
  items: QueueItem[]
  totals: Record<MoneyState, number>
  /** Collectible + disputed + promised. Paid and closed invoices are out. */
  openCents: number
  followupsCompleted: number
  /** Invoices that needed something today, were acted on, and need nothing else today. */
  handledToday: number
  suggestedIds: Set<string>
}

/** True if the invoice was in need of action when one of today's entries was made. Acting on one that was only waiting uses no daily slot. */
function neededActionToday(c: CaseState, today: ISODate): boolean {
  const entries = c.history.filter((e) => e.type !== 'voided' && !c.voidedIds.has(e.id))
  return entries.some((e, i) => e.source === 'operator' && e.at === today && isActive(assess(buildCase(c.invoice, entries.slice(0, i)), today)))
}

export function buildDesk(invoices: Invoice[], events: CaseEvent[], today: ISODate): Desk {
  const items = invoices
    .map((invoice) => buildCase(invoice, events))
    .map((c): QueueItem => ({ c, ...assess(c, today) }))
    .sort(comparePriority)

  const totals: Desk['totals'] = { collectible: 0, disputed: 0, promised: 0, paid: 0, closed: 0 }
  let followupsCompleted = 0
  let handledToday = 0
  for (const item of items) {
    totals[item.money] += item.c.invoice.amountCents
    const mine = item.c.history.filter((e) => e.source === 'operator' && e.type !== 'voided' && !item.c.voidedIds.has(e.id))
    followupsCompleted += mine.filter((e) => e.type === 'followup_logged' || e.type === 'action_completed').length
    if (!isActive(item) && neededActionToday(item.c, today)) handledToday++
  }

  const slots = Math.max(0, DAILY_PICKS - handledToday)
  return {
    items, totals, followupsCompleted, handledToday,
    openCents: totals.collectible + totals.disputed + totals.promised,
    suggestedIds: new Set(items.filter(isActive).slice(0, slots).map((i) => i.c.invoice.id)),
  }
}
