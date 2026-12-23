import type { CaseState } from './caseState'
import { addWorkdays, daysBetween, formatDate, formatMoney, plural } from './dates'
import type { ISODate, NextAction } from './types'

/** Two unanswered follow-ups: a third identical reminder is unlikely to add anything. */
export const ESCALATE_AFTER_UNANSWERED = 2
/** From this age, collectible money with no commitment stops being routine. */
export const AGED_DAYS = 30

export type Tier = 'act_first' | 'unblock' | 'routine' | 'waiting' | 'done'
export type MoneyState = 'collectible' | 'disputed' | 'promised' | 'paid' | 'closed'
export type FormType =
  | 'followup_logged' | 'action_planned' | 'action_completed' | 'promise_recorded'
  | 'dispute_recorded' | 'dispute_resolved' | 'payment_received' | 'closed_without_payment'

export interface Assessment {
  tier: Tier
  money: MoneyState
  daysOverdue: number
  /** Short fact shown in the queue. */
  status: string
  /** Broken promises the status does not already tell. Shown, but it does not change the order. */
  brokenNote: string | null
  suggestion: { title: string; form: FormType; prefill?: NextAction } | null
  why: { recoverability: string; urgency: string; relationship: string } | null
}

export const TIERS: { id: Tier; title: string; rule: string }[] = [
  { id: 'act_first', title: 'Act first', rule: `Undisputed money where something already slipped: a broken promise, ${ESCALATE_AFTER_UNANSWERED}+ unanswered follow-ups, or ${AGED_DAYS}+ days overdue with no commitment. Also any planned action past its date.` },
  { id: 'unblock', title: 'Unblock a dispute', rule: 'The customer contests the invoice. Asking for payment will not help until someone settles the claim.' },
  { id: 'routine', title: 'Routine follow-up', rule: 'Undisputed and recent. A normal reminder is enough.' },
  { id: 'waiting', title: 'Waiting', rule: 'A promise is not due yet, or someone has a next action with a future date. Nothing to do today.' },
  { id: 'done', title: 'Resolved', rule: 'Paid, or closed without payment.' },
]

export const OWNER_LABEL = { operator: 'You (finance operator)', account_manager: 'Account manager (simulated)' } as const
export const CLOSE_LABEL = { credit_note: 'credit note issued', reissued: 'cancelled and reissued', written_off: 'written off by finance' } as const

export function moneyState(c: CaseState, today: ISODate): MoneyState {
  if (c.settled) return c.settled.kind
  if (c.dispute) return 'disputed'
  // A promise covers the whole promised day. It is broken from the next day on.
  if (c.promisedFor && c.promisedFor >= today) return 'promised'
  return 'collectible'
}

export function assess(c: CaseState, today: ISODate): Assessment {
  const money = moneyState(c, today)
  const daysOverdue = Math.max(0, daysBetween(c.invoice.dueDate, today))
  const isBroken = money === 'collectible' && c.promisedFor !== null
  const broken = c.brokenBefore + (isBroken ? 1 : 0)
  const base = { money, daysOverdue, brokenNote: broken > (isBroken ? 1 : 0) ? `${plural(broken, 'broken promise')} so far` : null }

  if (c.settled) {
    return {
      ...base, brokenNote: null, tier: 'done', suggestion: null, why: null,
      status: c.settled.kind === 'paid' ? `Paid ${formatDate(c.settled.on)}` : `Closed: ${CLOSE_LABEL[c.settled.reason]}`,
    }
  }

  const amount = formatMoney(c.invoice.amountCents)
  const { plan, checkBack } = c

  // A plan that has reached its date is unfinished work until someone records the result.
  if (plan && plan.dueDate <= today) {
    const late = daysBetween(plan.dueDate, today)
    const mine = plan.owner === 'operator'
    return {
      ...base,
      tier: late > 0 ? 'act_first' : openTier(c, money, daysOverdue),
      status: late > 0 ? `Planned action ${plural(late, 'day')} late` : 'Planned for today, not done',
      suggestion: { title: mine ? `Finish: ${plan.action}` : `Ask the account manager for the result of: ${plan.action}`, form: 'action_completed' },
      why: {
        recoverability: recoverability(c, money, amount),
        urgency: late > 0 ? `This was due ${formatDate(plan.dueDate)} and has no recorded result.` : 'It is due today. Planning it does not count as doing it.',
        relationship: mine ? 'We set this step ourselves. Finish it before starting something else with this customer.' : 'The account manager owns the conversation. Check with them before contacting the customer.',
      },
    }
  }

  // From here a plan can only be in the future. Whatever comes first brings the invoice back.
  const waits: { until: ISODate; setOn: ISODate | null; status: string }[] = []
  if (plan) waits.push({ until: plan.dueDate, setOn: plan.setOn, status: `Waiting for ${plan.owner === 'operator' ? 'your planned action' : 'account manager'} until ${formatDate(plan.dueDate)}` })
  if (checkBack && checkBack.on > today) waits.push({ until: checkBack.on, setOn: checkBack.setOn, status: checkBack.replied ? `Replied, check back on ${formatDate(checkBack.on)}` : `Waiting for reply until ${formatDate(checkBack.on)}` })
  const wait = waits.sort((a, b) => a.until.localeCompare(b.until))[0]

  // A later next step must not hide a promise that broke after that step was set...
  const brokeSince = money === 'collectible' && c.promisedFor !== null && waits.every((w) => w.setOn !== null && w.setOn <= c.promisedFor!)
  // ...nor a live promise that runs out before it.
  const promiseEndsFirst = money === 'promised' && !!wait && c.promisedFor! < wait.until
  const checkBackDue = !!plan && !!checkBack && checkBack.on <= today && money !== 'promised'

  if (wait && !brokeSince && checkBackDue) {
    const manager = plan.owner === 'account_manager'
    return {
      ...base, tier: openTier(c, money, daysOverdue), status: 'Time to check back, planned action still open',
      suggestion: { title: 'Look for a reply and log what happened', form: 'followup_logged' },
      why: {
        recoverability: recoverability(c, money, amount),
        urgency: `You set ${formatDate(checkBack.on)} to check back. ${manager ? 'The account manager' : 'You'} also ${manager ? 'has' : 'have'} an action open until ${formatDate(plan.dueDate)}.`,
        relationship: manager ? 'The account manager is working on this too. Check with them before contacting the customer.' : 'Look for an answer first, so the customer is not contacted twice about the same thing.',
      },
    }
  }

  if (wait && !brokeSince && !promiseEndsFirst) {
    return {
      ...base, tier: 'waiting', status: wait.status,
      suggestion: null,
      why: {
        recoverability: recoverability(c, money, amount),
        urgency: `Nothing is due before ${formatDate(wait.until)}. It returns to the queue that day if still open.`,
        relationship: 'A next step is already set. Another contact now would cut across it.',
      },
    }
  }

  if (money === 'promised') {
    const left = daysBetween(today, c.promisedFor!)
    return {
      ...base, tier: 'waiting', status: left === 0 ? 'Promised for today' : `Promised in ${plural(left, 'day')}`,
      suggestion: null,
      why: {
        recoverability: recoverability(c, money, amount),
        urgency: `The promise runs through ${formatDate(c.promisedFor!)}. If unpaid, it moves to Act first the next day.`,
        relationship: broken
          ? `They gave a new date after ${plural(broken, 'broken promise')}. Wait for it, and check the bank that day.`
          : 'They gave a date and have not missed it. Chasing now would question a promise they may keep.',
      },
    }
  }

  if (c.dispute?.worked) {
    return {
      ...base, tier: 'unblock', status: 'Dispute result not recorded',
      suggestion: { title: 'Settle the dispute, or plan the next step if it is still open', form: 'dispute_resolved' },
      why: {
        recoverability: recoverability(c, money, amount),
        urgency: 'The work on this claim was marked done, but the dispute is still open here.',
        relationship: 'Tell the customer the outcome before asking for payment.',
      },
    }
  }

  if (c.dispute) {
    return c.dispute.checked
      ? {
          ...base, tier: 'unblock', status: 'Disputed, unresolved',
          suggestion: {
            title: 'Route the dispute to the account manager', form: 'action_planned',
            prefill: {
              owner: 'account_manager', dueDate: addWorkdays(today, 2),
              action: c.dispute.reason === 'quantities'
                ? 'Compare the delivery record with the invoiced quantities and agree the correct amount with the customer'
                : 'Agree with the customer what is owed and report back',
            },
          },
          why: {
            recoverability: recoverability(c, money, amount),
            urgency: `${plural(daysOverdue, 'day')} overdue and nobody owns a next step, so it will keep ageing.`,
            relationship: 'A payment reminder would ignore their complaint. The account manager can settle the commercial question.',
          },
        }
      : {
          ...base, tier: 'unblock', status: 'Claim not checked',
          suggestion: {
            title: 'Check the invoice against the order', form: 'action_planned',
            prefill: { owner: 'operator', dueDate: today, action: 'Ask which details are wrong and compare the invoice with the order' },
          },
          why: {
            recoverability: recoverability(c, money, amount),
            urgency: `${daysOverdue < AGED_DAYS ? 'Only ' : ''}${plural(daysOverdue, 'day')} overdue, but if the invoice is wrong the customer cannot pay it.`,
            relationship: 'The mistake may be ours. Check before asking for money or bringing in the account manager.',
          },
        }
  }

  // Without this, an escalation that was already done would be suggested again.
  if (c.managerReported) {
    return {
      ...base, tier: isAtRisk(c, money, daysOverdue) ? 'act_first' : 'routine', status: 'Account manager reported back',
      suggestion: { title: 'Read the result in the history and set the next step', form: 'action_planned' },
      why: {
        recoverability: recoverability(c, money, amount),
        urgency: 'The account manager finished their action, but there is no payment date, dispute or next step yet.',
        relationship: 'Build on what the account manager learned instead of starting again with a reminder.',
      },
    }
  }

  if (c.unanswered >= ESCALATE_AFTER_UNANSWERED && c.managerTried) {
    return {
      ...base, tier: 'act_first', status: `${c.unanswered} follow-ups unanswered`,
      suggestion: { title: 'Choose a different next step', form: 'action_planned' },
      why: {
        recoverability: recoverability(c, money, amount),
        urgency: `${plural(daysOverdue, 'day')} overdue and ${c.unanswered} follow-ups without an answer. The account manager has already stepped in.`,
        relationship: 'Read what the account manager reported in the history before anyone contacts the customer again.',
      },
    }
  }

  if (c.unanswered >= ESCALATE_AFTER_UNANSWERED) {
    return {
      ...base, tier: 'act_first', status: `${c.unanswered} follow-ups unanswered`,
      suggestion: {
        title: 'Ask the account manager to make contact', form: 'action_planned',
        prefill: { owner: 'account_manager', dueDate: addWorkdays(today, 2), action: 'Reach the customer through your own contact and get a payment date or a reason' },
      },
      why: {
        recoverability: recoverability(c, money, amount),
        urgency: `${plural(daysOverdue, 'day')} overdue and ${c.unanswered} follow-ups without an answer.`,
        relationship: c.invoice.accountManagerAvailable
          ? 'An account manager is available and may have a better contact than another reminder would reach.'
          : 'The account manager may have a better contact. We do not know if one is available, so confirm first.',
      },
    }
  }

  if (c.promisedFor) {
    const late = daysBetween(c.promisedFor, today)
    return {
      ...base, tier: 'act_first', status: `Promise broken ${plural(late, 'day')} ago`,
      suggestion: { title: 'Call about the missed promise and get a new date', form: 'followup_logged' },
      why: {
        recoverability: recoverability(c, money, amount),
        urgency: `The promised day was ${formatDate(c.promisedFor)} and no payment is recorded.`,
        relationship: broken > 1
          ? `They have missed ${broken} dates. Ask what changed before you accept another one.`
          : 'They have engaged with us before, so refer to their own date and ask what happened.',
      },
    }
  }

  return {
    ...base,
    tier: isAtRisk(c, money, daysOverdue) ? 'act_first' : 'routine',
    status: !c.everContacted ? 'Never contacted' : c.unanswered ? '1 follow-up unanswered' : 'No payment date agreed',
    suggestion: {
      title: !c.everContacted ? 'Send a first, friendly reminder' : c.unanswered ? 'Send a second reminder' : 'Ask for a payment date',
      form: 'followup_logged',
    },
    why: {
      recoverability: recoverability(c, money, amount),
      urgency: daysOverdue >= AGED_DAYS
        ? `${plural(daysOverdue, 'day')} overdue with no commitment to pay.`
        : `${plural(daysOverdue, 'day')} overdue. It can wait a day if today is full.`,
      relationship: !c.everContacted
        ? 'We have not spoken to them. Assume an oversight and do not escalate.'
        : 'Keep it a normal finance conversation. There is no reason to escalate yet.',
    },
  }
}

const isAtRisk = (c: CaseState, money: MoneyState, daysOverdue: number) =>
  money === 'collectible' && (c.promisedFor !== null || c.unanswered >= ESCALATE_AFTER_UNANSWERED || daysOverdue >= AGED_DAYS)

/** Group for an invoice that needs something today. */
const openTier = (c: CaseState, money: MoneyState, daysOverdue: number): Tier =>
  money === 'disputed' ? 'unblock' : isAtRisk(c, money, daysOverdue) ? 'act_first' : 'routine'

function recoverability(c: CaseState, money: MoneyState, amount: string): string {
  if (money === 'disputed') {
    return c.dispute!.checked
      ? `The ${amount} is contested. Hold it out of collectible cash until the dispute is settled.`
      : `The ${amount} is on hold because of an unchecked claim. We do not know yet if the invoice is right.`
  }
  if (money === 'promised') return `The ${amount} is not disputed and has a payment date. A promise is still not cash.`
  return `The ${amount} is not disputed, so nothing we know of blocks payment.`
}

export interface QueueItem extends Assessment { c: CaseState }

const tierRank = (tier: Tier) => TIERS.findIndex((t) => t.id === tier)

/** Tier first, then amount, then age. No score: each position can be read off these three facts. */
export function comparePriority(a: QueueItem, b: QueueItem): number {
  return (
    tierRank(a.tier) - tierRank(b.tier) ||
    b.c.invoice.amountCents - a.c.invoice.amountCents ||
    b.daysOverdue - a.daysOverdue ||
    a.c.invoice.id.localeCompare(b.c.invoice.id)
  )
}

export const isActive = (item: Pick<Assessment, 'tier'>) => item.tier !== 'waiting' && item.tier !== 'done'
