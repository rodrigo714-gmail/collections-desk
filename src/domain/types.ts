export type ISODate = string // YYYY-MM-DD, calendar day with no time zone

export interface Invoice {
  id: string
  customer: string
  amountCents: number
  dueDate: ISODate
  /** Only East's brief says an account manager is available. Null means we were not told. */
  accountManagerAvailable: true | null
  /** Things the sample does not tell us. Shown to the operator instead of being guessed. */
  unknowns: string[]
}

export type Owner = 'operator' | 'account_manager'
export type DisputeReason = 'quantities' | 'invoice_details' | 'price' | 'other'
export type Channel = 'email' | 'phone' | 'other'
/** How a finished action touched the customer, so the desk never claims contact that did not happen. */
export type ContactResult = 'none' | 'no_answer' | 'replied'
export type CloseReason = 'credit_note' | 'reissued' | 'written_off'

export interface NextAction {
  owner: Owner
  action: string
  dueDate: ISODate
}

interface Base {
  id: string
  invoiceId: string
  /** Day it happened. Null when the sample gives no date. */
  at: ISODate | null
  source: 'sample' | 'operator'
}

/**
 * Everything the desk knows is an append-only list of these.
 * `payment_received` is the only event that can ever count as cash.
 */
export type CaseEvent = Base &
  (
    | { type: 'followup_logged'; channel: Channel | null; replied: boolean; note: string; checkBackOn: ISODate | null }
    | { type: 'action_planned'; next: NextAction }
    /** `contact` is missing in entries saved before the form asked for it. */
    | { type: 'action_completed'; note: string; contact?: ContactResult }
    | { type: 'promise_recorded'; promisedFor: ISODate; note: string }
    | { type: 'dispute_recorded'; reason: DisputeReason; checked: boolean; note: string }
    | { type: 'dispute_resolved'; note: string }
    | { type: 'payment_received'; receivedOn: ISODate; reference: string }
    | { type: 'closed_without_payment'; reason: CloseReason; note: string }
    | { type: 'voided'; targetId: string }
  )

export type EventType = CaseEvent['type']

type DistributiveOmit<T, K extends PropertyKey> = T extends unknown ? Omit<T, K> : never
/** What a form produces; the store adds id, day and source. */
export type Draft = DistributiveOmit<CaseEvent, keyof Base>
