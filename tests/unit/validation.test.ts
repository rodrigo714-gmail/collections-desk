import { beforeEach, describe, expect, it, vi } from 'vitest'
import { buildCase } from '../../src/domain/caseState'
import { addDays } from '../../src/domain/dates'
import { INVOICES, SAMPLE_DAY as today, SEED_EVENTS } from '../../src/domain/seed'
import type { Draft } from '../../src/domain/types'
import { validate } from '../../src/domain/validation'
import { freshState, load, parseSaved, save, STORAGE_KEY } from '../../src/storage'

const c = (id: string) => buildCase(INVOICES.find((i) => i.id === id)!, SEED_EVENTS)
const errors = (id: string, draft: Draft) => Object.keys(validate(draft, c(id), today))

describe('validation', () => {
  const promise = (promisedFor: string): Draft => ({ type: 'promise_recorded', promisedFor, note: '' })
  it.each([
    ['', ['promisedFor']], ['2026-02-31', ['promisedFor']], [addDays(today, -1), ['promisedFor']],
    [today, []], [addDays(today, 90), []], [addDays(today, 91), ['promisedFor']],
  ])('promise date %s', (date, expected) => expect(errors('BROOK', promise(date))).toEqual(expected))

  it('refuses a promise while a dispute is open', () => expect(errors('ASTER', promise(today))).toEqual(['form']))

  it('refuses an incomplete follow-up', () => {
    const followup = (replied: boolean, note: string, checkBackOn: string | null): Draft => ({ type: 'followup_logged', channel: 'phone', replied, note, checkBackOn })
    expect(errors('BROOK', followup(false, '', null))).toEqual(['checkBackOn'])
    expect(errors('BROOK', followup(false, '', today))).toEqual(['checkBackOn'])
    expect(errors('BROOK', followup(true, ' ', addDays(today, 1)))).toEqual(['note'])
    expect(errors('BROOK', followup(false, '', addDays(today, 1)))).toEqual([])
  })

  it('never records a channel or reason nobody chose', () => {
    expect(errors('BROOK', { type: 'followup_logged', channel: null, replied: false, note: '', checkBackOn: addDays(today, 1) })).toEqual(['channel'])
    expect(errors('BROOK', { type: 'dispute_recorded', reason: '' as never, checked: false, note: 'Wrong price' })).toEqual(['reason'])
    expect(errors('BROOK', { type: 'closed_without_payment', reason: '' as never, note: 'Approved' })).toEqual(['reason'])
  })

  it('needs a concrete next action', () => {
    expect(errors('ASTER', { type: 'action_planned', next: { owner: 'account_manager', action: '   ', dueDate: '' } })).toEqual(['action', 'dueDate'])
  })

  it('refuses future payments and payments with no reference', () => {
    expect(errors('EAST', { type: 'payment_received', receivedOn: addDays(today, 1), reference: '' })).toEqual(['receivedOn', 'reference'])
    expect(errors('EAST', { type: 'payment_received', receivedOn: today, reference: 'REF-1' })).toEqual([])
  })
})

describe('storage', () => {
  let store: Record<string, string>
  beforeEach(() => {
    store = {}
    vi.stubGlobal('localStorage', {
      getItem: (k: string) => store[k] ?? null,
      setItem: (k: string, v: string) => { store[k] = v },
    })
  })

  it('round-trips', () => {
    expect(save(freshState())).toBe(true)
    expect(load()).toEqual({ state: freshState(), problem: null })
  })

  it('falls back to the sample and keeps unreadable data aside', () => {
    store[STORAGE_KEY] = '{oops'
    expect(load()).toEqual({ state: freshState(), problem: 'unreadable' })
    expect(store[`${STORAGE_KEY}/unreadable`]).toBe('{oops')
  })

  it.each(['null', '{}', '{"today":"2026-12-14","events":[{}]}', '{"today":"nope","events":[]}'])('rejects %s', (raw) =>
    expect(parseSaved(raw)).toBeNull())

  it('reports a failed save', () => {
    vi.stubGlobal('localStorage', { getItem: () => null, setItem: () => { throw new Error('quota') } })
    expect(save(freshState())).toBe(false)
  })
})
