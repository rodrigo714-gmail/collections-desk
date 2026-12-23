import type { FormType, Tier } from '../../src/domain/rules'
import type { Draft, Owner } from '../../src/domain/types'

/**
 * What a finance operator should be told in each situation, and why.
 * Written from the business rules before running the code. If a case fails, first decide which of the two is wrong:
 * do not copy the app's answer here. Days count from today: -3 is three days ago.
 */
export interface PriorityCase {
  name: string
  because: string
  overdue: number
  history?: [day: number, entry: (day: (offset: number) => string) => Draft][]
  group: Tier
  /** Form the suggestion opens. Null: nothing to do today. */
  action: FormType | null
  /** Who the suggestion proposes. Left out when it proposes nobody. */
  owner?: Owner
  /** Repeated broken promises shown next to the status. */
  broken?: string
}

type Entry = NonNullable<PriorityCase['history']>[number][1]
const followup = (checkBack: number, replied = false): Entry => (day) => ({ type: 'followup_logged', channel: 'phone', replied, note: 'Asked about the invoice', checkBackOn: day(checkBack) })
const promise = (date: number): Entry => (day) => ({ type: 'promise_recorded', promisedFor: day(date), note: '' })
const plan = (owner: Owner, due: number): Entry => (day) => ({ type: 'action_planned', next: { owner, action: 'Agree the next step', dueDate: day(due) } })
const done = (contact: 'none' | 'no_answer' | 'replied'): Entry => () => ({ type: 'action_completed', contact, note: 'Result noted' })
const dispute = (checked: boolean): Entry => () => ({ type: 'dispute_recorded', reason: 'quantities', checked, note: 'Fewer boxes arrived' })
const settle: Entry = () => ({ type: 'dispute_resolved', note: 'Full amount confirmed' })
const paid: Entry = (day) => ({ type: 'payment_received', receivedOn: day(0), reference: 'WIRE-1' })
const writtenOff: Entry = () => ({ type: 'closed_without_payment', reason: 'written_off', note: 'Approved by finance' })

export const PRIORITY_CASES: PriorityCase[] = [
  // First contact and age
  { name: 'never contacted, 10 days', because: 'Probably an oversight. A friendly reminder is enough.', overdue: 10, group: 'routine', action: 'followup_logged' },
  { name: 'never contacted, 29 days', because: 'One day short of the age limit.', overdue: 29, group: 'routine', action: 'followup_logged' },
  { name: 'never contacted, 30 days', because: 'Old enough to go first, but still nobody has asked, so do not escalate.', overdue: 30, group: 'act_first', action: 'followup_logged' },

  // Silence
  { name: 'one follow-up, answer not due yet', because: 'We said we would wait.', overdue: 12, history: [[-1, followup(2)]], group: 'waiting', action: null },
  { name: 'one follow-up, no answer by the agreed day', because: 'One silence is normal. Ask again.', overdue: 12, history: [[-3, followup(0)]], group: 'routine', action: 'followup_logged' },
  { name: 'two follow-ups without an answer', because: 'A third identical reminder adds nothing. Try another contact.', overdue: 12, history: [[-6, followup(-3)], [-3, followup(0)]], group: 'act_first', action: 'action_planned', owner: 'account_manager' },
  { name: 'silent twice, then replied', because: 'They are talking to us again, so go back to asking for a date.', overdue: 20, history: [[-9, followup(-6)], [-6, followup(-3)], [-3, followup(0, true)]], group: 'routine', action: 'followup_logged' },
  { name: 'account manager reported on a silent customer', because: 'Somebody must decide using that report.', overdue: 60, history: [[-9, followup(-6)], [-6, followup(-3)], [-3, plan('account_manager', 0)], [0, done('none')]], group: 'act_first', action: 'action_planned' },
  { name: 'still silent after the account manager tried', because: 'Escalating to the same person again is not a new idea.', overdue: 60, history: [[-12, followup(-9)], [-9, followup(-6)], [-6, plan('account_manager', -3)], [-3, done('no_answer')], [-2, followup(0)]], group: 'act_first', action: 'action_planned' },

  // Promises
  { name: 'promise for today', because: 'The promised day is not over.', overdue: 20, history: [[-3, promise(0)]], group: 'waiting', action: null },
  { name: 'promise broken yesterday on a recent invoice', because: 'A missed date matters more than age.', overdue: 3, history: [[-2, promise(-1)]], group: 'act_first', action: 'followup_logged' },
  { name: 'new promise after a broken one', because: 'Give them the new date, but remember the first.', overdue: 30, history: [[-9, promise(-5)], [0, promise(4)]], group: 'waiting', action: null, broken: '1 broken promise so far' },
  { name: 'date moved before it passed', because: 'They told us in time. Nothing was broken.', overdue: 30, history: [[-9, promise(1)], [0, promise(4)]], group: 'waiting', action: null },
  { name: 'third broken promise', because: 'The operator should see the pattern before accepting a fourth date.', overdue: 40, history: [[-20, promise(-15)], [-14, promise(-8)], [-7, promise(-1)]], group: 'act_first', action: 'followup_logged', broken: '3 broken promises so far' },
  { name: 'broken promise, then a dispute that was settled', because: 'The full amount stands, and the missed date still happened.', overdue: 40, history: [[-20, promise(-15)], [-10, dispute(true)], [-1, settle]], group: 'act_first', action: 'followup_logged', broken: '1 broken promise so far' },
  { name: 'broken promise with a check-back agreed afterwards', because: 'We already reacted to it and are waiting for the answer.', overdue: 40, history: [[-9, promise(-5)], [-1, followup(2)]], group: 'waiting', action: null },
  { name: 'promise broke while a later action was planned', because: 'The plan was made believing they would pay.', overdue: 20, history: [[-5, promise(-1)], [-4, plan('operator', 6)]], group: 'act_first', action: 'followup_logged' },
  { name: 'live promise that ends before the planned action', because: 'Nothing to do until the promised day ends.', overdue: 20, history: [[-1, promise(2)], [0, plan('operator', 9)]], group: 'waiting', action: null },

  // Disputes
  { name: 'claim nobody has checked', because: 'The mistake may be ours. Check before involving anyone.', overdue: 5, history: [[-1, dispute(false)]], group: 'unblock', action: 'action_planned', owner: 'operator' },
  { name: 'known disagreement, 45 days', because: 'It is a commercial question. A reminder would ignore the complaint.', overdue: 45, history: [[-9, dispute(true)]], group: 'unblock', action: 'action_planned', owner: 'account_manager' },
  { name: 'dispute with the account manager until Friday', because: 'Somebody owns it and the day has not come.', overdue: 45, history: [[-9, dispute(true)], [-1, plan('account_manager', 3)]], group: 'waiting', action: null },
  { name: 'dispute whose planned action is late', because: 'The step that should unblock the money slipped.', overdue: 45, history: [[-9, dispute(true)], [-5, plan('account_manager', -1)]], group: 'act_first', action: 'action_completed' },
  { name: 'dispute work finished, claim still open', because: 'The result has to be recorded before asking for money.', overdue: 45, history: [[-9, dispute(true)], [-5, plan('account_manager', 0)], [0, done('replied')]], group: 'unblock', action: 'dispute_resolved' },
  { name: 'dispute settled on a recent invoice', because: 'It is a normal invoice again.', overdue: 12, history: [[-9, dispute(true)], [0, settle]], group: 'routine', action: 'followup_logged' },

  // Planned work
  { name: 'action planned for today', because: 'Planning it is not doing it.', overdue: 10, history: [[-2, plan('operator', 0)]], group: 'routine', action: 'action_completed' },
  { name: 'customer reached through a planned call', because: 'We have spoken, so ask for a date instead of a first reminder.', overdue: 10, history: [[-1, plan('operator', 0)], [0, done('replied')]], group: 'routine', action: 'followup_logged' },

  // Finished
  { name: 'paid', because: 'Nothing left to do.', overdue: 60, history: [[0, paid]], group: 'done', action: null },
  { name: 'written off', because: 'Out of the queue, but not cash.', overdue: 200, history: [[0, writtenOff]], group: 'done', action: null },
]

/** The first one must be listed above the second. */
export const ORDER_CASES: { because: string; first: [amount: number, name: string]; second: [amount: number, name: string] }[] = [
  { because: 'Inside a group, more money goes first.', first: [9000, 'third broken promise'], second: [3500, 'promise broken yesterday on a recent invoice'] },
  { because: 'With the same amount, the older invoice goes first.', first: [3000, 'third broken promise'], second: [3000, 'promise broken yesterday on a recent invoice'] },
  { because: 'Collectible money that slipped goes before a larger dispute.', first: [3500, 'promise broken yesterday on a recent invoice'], second: [12000, 'known disagreement, 45 days'] },
  { because: 'A small dispute nobody owns keeps ageing. A first reminder can wait a day.', first: [500, 'claim nobody has checked'], second: [8000, 'never contacted, 10 days'] },
  { because: 'An invoice that needs nothing today never hides one that does.', first: [100, 'never contacted, 10 days'], second: [50000, 'promise for today'] },
]
