import { expect, test, type Locator, type Page } from '@playwright/test'

const row = (page: Page, id: string) => page.getByTestId(`row-${id}`)
const save = (page: Page) => page.getByRole('button', { name: 'Save', exact: true }).click()

test.beforeEach(async ({ page }) => { await page.goto('./') })

test('Aster and Brook lead to different actions, and Aster’s next action survives a reload', async ({ page }) => {
  await row(page, 'BROOK').click()
  await expect(page.getByRole('region', { name: 'Suggested action' })).toContainText('Send a first, friendly reminder')

  // By link: on a phone the queue is hidden while an invoice is open.
  await page.goto('./#ASTER')
  await expect(page.getByRole('region', { name: 'Suggested action' })).toContainText('Route the dispute to the account manager')
  await page.getByRole('button', { name: 'Set next action or owner' }).first().click()
  await expect(page.getByLabel('Owner', { exact: true })).toHaveValue('account_manager')
  await expect(page.getByLabel('Do it by')).toHaveValue('2026-12-16')
  await save(page)

  await expect(page.getByRole('status')).toContainText('No payment recorded; $12,000 is still open')
  await page.reload()
  await expect(page.getByRole('region', { name: 'Next action' })).toContainText('Compare the delivery record')
  await expect(row(page, 'ASTER')).toContainText('Waiting for account manager until Wed 16 Dec 2026')
  await expect(page.getByTestId('total-paid')).toHaveText('$0')
  await expect(page.getByTestId('total-disputed')).toHaveText('$14,400')
  await expect(page.getByTestId('handled')).toHaveText('1 of 3')
})

test('a promise waits, then breaks the day after its date', async ({ page }) => {
  await row(page, 'CREST').click()
  await expect(page.getByTestId('detail-status')).toHaveText('Promised in 2 days')
  const next = page.getByRole('button', { name: 'Go to next day' })
  await next.click()
  await next.click()
  await expect(page.getByTestId('detail-status')).toHaveText('Promised for today')
  await expect(page.getByTestId('total-promised')).toHaveText('$6,000')
  await next.click()
  await expect(page.getByTestId('detail-status')).toHaveText('Promise broken 1 day ago')
  await expect(page.getByTestId('total-promised')).toHaveText('$0')
})

test('payment needs a reference and confirmation, updates totals, and can be undone', async ({ page }) => {
  await row(page, 'EAST').click()
  await page.getByRole('button', { name: 'Mark payment received' }).click()
  await page.getByLabel('Received on').fill('2026-12-15')
  await save(page)
  await expect(page.getByText('cannot be received in the future')).toBeVisible()
  await expect(page.getByText('Enter the bank or remittance reference.')).toBeVisible()
  await expect(page.getByLabel('Received on')).toBeFocused()
  await expect(page.getByTestId('total-paid')).toHaveText('$0')

  await page.getByLabel('Received on').fill('2026-12-14')
  await page.getByLabel('Bank or remittance reference').fill('WIRE-778')
  await page.getByLabel('The full $9,000 arrived').check()
  await save(page)
  await expect(page.getByTestId('total-paid')).toHaveText('$9,000')
  await expect(page.getByTestId('total-open')).toHaveText('$25,700')
  await expect(page.getByTestId('followups')).toHaveText('0')

  await page.reload()
  await expect(page.getByTestId('total-paid')).toHaveText('$9,000')
  await page.getByRole('button', { name: 'Undo last entry' }).click()
  await expect(page.getByTestId('total-paid')).toHaveText('$0')
  await expect(page.getByTestId('total-open')).toHaveText('$34,700')
})

test('a logged reminder completes a follow-up but is not cash', async ({ page }) => {
  await row(page, 'BROOK').click()
  await page.getByRole('button', { name: 'Log a follow-up' }).first().click()
  await page.getByLabel('Channel').selectOption('email')
  await page.getByLabel('Check back on').fill('')
  await save(page)
  await expect(page.getByText('Choose a date.')).toBeVisible()
  await page.getByLabel('Check back on').fill('2026-12-17')
  await save(page)
  await expect(page.getByTestId('followups')).toHaveText('1')
  await expect(page.getByTestId('total-paid')).toHaveText('$0')
  await expect(page.getByTestId('total-open')).toHaveText('$34,700')
})

test('no matches and everything resolved both have a way forward', async ({ page }) => {
  await page.getByLabel('Find customer').fill('zzz')
  await expect(page.getByRole('heading', { name: 'No invoices match' })).toBeVisible()
  await page.getByRole('button', { name: 'Clear filters' }).click()
  await expect(row(page, 'EAST')).toBeVisible()

  await page.getByRole('button', { name: 'Show all resolved' }).click()
  await expect(page.getByRole('heading', { name: 'Every invoice is resolved' })).toBeVisible()
  await expect(page.getByTestId('total-paid')).toHaveText('$22,700')
  await page.getByRole('button', { name: 'Review resolved invoices' }).click()
  await expect(row(page, 'ASTER')).toContainText('credit note issued')
})

test('works with the keyboard only', async ({ page }) => {
  const tabTo = async (target: Locator) => {
    for (let i = 0; i < 40; i++) {
      await page.keyboard.press('Tab')
      if (await target.evaluate((e) => e === document.activeElement)) return
    }
    throw new Error('Not reachable with Tab')
  }
  await tabTo(row(page, 'EAST'))
  await page.keyboard.press('Enter')
  await expect(page.getByRole('heading', { name: 'East' })).toBeFocused()
  await page.keyboard.press('Tab')
  await expect(page.getByRole('button', { name: 'Set next action or owner' }).first()).toBeFocused()
  await page.keyboard.press('Enter')
  await expect(page.getByLabel('Owner', { exact: true })).toBeFocused()
  await tabTo(page.getByRole('button', { name: 'Save', exact: true }))
  await page.keyboard.press('Enter')
  await expect(page.getByRole('status')).toContainText('Saved.')
  await expect(page.getByRole('heading', { name: 'East' })).toBeFocused()
})

test('unreadable saved data falls back to the sample with a notice', async ({ page }) => {
  await page.evaluate(() => localStorage.setItem('collections-desk/v1', '{broken'))
  await page.reload()
  await expect(page.getByRole('alert')).toContainText('could not be read')
  await expect(row(page, 'EAST')).toBeVisible()
})

test('fits a phone without sideways scrolling', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 740 })
  await row(page, 'GROVE').click()
  await expect(page.getByRole('button', { name: 'Back to queue' })).toBeVisible()
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(360)
  await page.getByRole('button', { name: 'Back to queue' }).click()
  await expect(row(page, 'GROVE')).toBeVisible()
})

test('a new date after a broken promise waits, and the broken one stays visible', async ({ page }) => {
  await row(page, 'DUNE').click()
  await page.getByRole('button', { name: 'Record a new promise' }).click()
  await page.getByLabel('Customer will pay on').fill('2026-12-18')
  await save(page)
  await page.reload()
  await expect(page.getByTestId('detail-status')).toHaveText('Promised in 4 days')
  await expect(page.getByRole('region', { name: 'Suggested action' })).toContainText('a new date after 1 broken promise')
  await expect(row(page, 'DUNE')).toContainText('Promised in 4 days, 1 broken promise so far')
})
