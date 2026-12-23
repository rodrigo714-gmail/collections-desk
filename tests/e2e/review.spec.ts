import { expect, test, type Page } from '@playwright/test'

// Regressions found in an outside review of the first version.
const row = (page: Page, id: string) => page.getByTestId(`row-${id}`)
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })
const save = (page: Page) => button(page, 'Save').click()
const startDispute = async (page: Page) => {
  await row(page, 'BROOK').click()
  await button(page, 'Mark a dispute').click()
  await page.getByLabel('What does the customer dispute?').fill('Half-written note')
}
/** Accepts or refuses every dialog and keeps its type for checking. */
const answerDialogs = (page: Page, accept: boolean) => {
  const seen: string[] = []
  page.on('dialog', (d) => { seen.push(d.type()); void (accept ? d.accept() : d.dismiss()) })
  return seen
}

test.beforeEach(async ({ page }) => { await page.goto('./') })

test('README step 7: showing all resolved works while a search has no matches', async ({ page }) => {
  await page.getByLabel('Find customer').fill('zzz')
  await expect(page.getByRole('heading', { name: 'No invoices match' })).toBeVisible()
  await button(page, 'Show all resolved').click()
  await expect(page.getByRole('heading', { name: 'Every invoice is resolved' })).toBeVisible()
})

test('a finished call asks about contact, and Brook stops being "never contacted"', async ({ page }) => {
  await row(page, 'BROOK').click()
  await button(page, 'Set next action or owner').click()
  await page.getByRole('textbox', { name: 'Next action' }).fill('Call Brook')
  await save(page)
  await button(page, 'Mark planned action done').first().click()
  await page.getByLabel('What was the result?').fill('Spoke to Brook, they will check')
  await save(page)
  await expect(page.getByText('Choose whether anyone reached the customer.')).toBeVisible()
  await page.getByLabel('Did anyone reach the customer?').selectOption('replied')
  await save(page)
  await page.reload()
  await expect(page.getByTestId('detail-status')).toHaveText('No payment date agreed')
  await expect(page.getByRole('region', { name: 'Suggested action' })).not.toContainText('We have not spoken to them')
})

test('a follow-up on a disputed invoice warns, and keeps the account manager’s action', async ({ page }) => {
  await row(page, 'ASTER').click()
  await button(page, 'Set next action or owner').first().click()
  await save(page)
  await button(page, 'Log a follow-up').click()
  await expect(page.getByText('do not send a payment reminder')).toBeVisible()
  await expect(page.getByText('This does not finish the planned action')).toBeVisible()
  await page.getByLabel('Channel').selectOption('phone')
  await save(page)
  await page.reload()
  await expect(page.getByRole('region', { name: 'Next action' })).toContainText('Compare the delivery record')
  await expect(page.getByRole('region', { name: 'Check back' })).toContainText('waiting for a reply')

  await page.goto('./#BROOK')
  await button(page, 'Log a follow-up').first().click()
  await expect(page.getByText('do not send a payment reminder')).toHaveCount(0)
})

test('a customer who replied is shown as having replied', async ({ page }) => {
  await row(page, 'BROOK').click()
  await button(page, 'Log a follow-up').first().click()
  await page.getByLabel('Channel').selectOption('phone')
  await page.getByLabel('They replied').check()
  await page.getByLabel('What did they say?').fill('They will check the invoice')
  await save(page)
  await expect(page.getByRole('region', { name: 'Check back' })).toContainText('Customer replied, no payment date yet')
  await expect(row(page, 'BROOK')).toContainText('Replied, check back on')
})

for (const width of [360, 1280]) {
  test(`a long link never widens the page at ${width} pixels`, async ({ page }) => {
    const link = `https://mail.example.com/${'a1b2c3d4'.repeat(40)}`
    const fits = async () => {
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width)
      expect(await page.locator('.detail-column').evaluate((e) => e.scrollWidth - e.clientWidth)).toBeLessThanOrEqual(0)
    }
    await page.setViewportSize({ width, height: 740 })
    await row(page, 'BROOK').click()
    await button(page, 'Set next action or owner').click()
    await page.getByRole('textbox', { name: 'Next action' }).fill(link)
    await save(page)
    await fits()
    await button(page, 'Log a follow-up').click()
    await page.getByLabel('Channel').selectOption('email')
    await page.getByLabel('Note (optional)').fill(link)
    await fits()
    await save(page)
    await fits()
    if (width === 360) await button(page, 'Back to queue').click()
    await expect(row(page, 'BROOK')).toBeVisible()
    await fits()
  })
}

test('moving to the next day closes a discarded draft', async ({ page }) => {
  const dialogs = answerDialogs(page, true)
  await startDispute(page)
  await button(page, 'Go to next day').click()
  await expect(page.getByTestId('today')).toHaveText('Tue 15 Dec 2026')
  await expect(page.locator('form')).toHaveCount(0)
  expect(dialogs).toEqual(['confirm'])
})

test('reloading with a draft asks first', async ({ page }) => {
  const dialogs = answerDialogs(page, true)
  await startDispute(page)
  await page.reload()
  expect(dialogs).toEqual(['beforeunload'])
  await page.reload()
  expect(dialogs).toHaveLength(1)
})

test('an impossible date is named as such', async ({ page, browserName }) => {
  await row(page, 'BROOK').click()
  await button(page, 'Record a payment promise').click()
  const date = page.getByLabel('Customer will pay on')
  // 12 December reads the same in both orders. Playwright's WebKit builds do not take typed dates at all.
  await date.focus()
  await page.keyboard.type('12122026')
  test.skip(browserName === 'webkit' && await date.inputValue() !== '2026-12-12', 'Dates cannot be typed in this browser build')
  await expect(date).toHaveValue('2026-12-12')
  // 31 February, typed month first or day first depending on the browser's region.
  for (const digits of ['02312027', '31022027']) {
    await date.fill('')
    await date.focus()
    await page.keyboard.type(digits)
    if (await date.evaluate((e: HTMLInputElement) => e.validity.badInput)) break
  }
  expect(await date.evaluate((e: HTMLInputElement) => e.validity.badInput)).toBe(true)
  await save(page)
  await expect(page.getByText('Enter a real calendar date.')).toBeVisible()
  await expect(date).toBeFocused()
})

test('focus survives buttons that disappear, and stays on screen after Cancel', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 720 })
  await page.getByLabel('Find customer').fill('zzz')
  await button(page, 'Clear filters').press('Enter')
  await expect(page.getByLabel('Find customer')).toBeFocused()

  await row(page, 'BROOK').press('Enter')
  await button(page, 'Close without payment').press('Enter')
  await button(page, 'Cancel').press('Enter')
  const title = page.getByRole('heading', { name: 'Brook' })
  await expect(title).toBeFocused()
  await expect(title).toBeInViewport({ ratio: 1 })
  expect(await title.evaluate((e) => getComputedStyle(e).outlineStyle)).not.toBe('none')

  await button(page, 'Show all resolved').press('Enter')
  await button(page, 'Review resolved invoices').press('Enter')
  await expect(page.getByRole('radio', { name: /Resolved/ })).toBeFocused()
})

test('browser Back closes the invoice instead of leaving the app', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await row(page, 'EAST').click()
  await expect(page).toHaveURL(/#EAST$/)
  await page.goBack()
  await expect(row(page, 'EAST')).toBeFocused()

  await row(page, 'DUNE').click()
  await button(page, 'Back to queue').click()
  await expect(row(page, 'DUNE')).toBeFocused()
  await expect(page).not.toHaveURL(/#/)
})

test('browser Back keeps a draft when the operator says no', async ({ page }) => {
  await startDispute(page)
  answerDialogs(page, false)
  await page.goBack()
  await expect(page.getByLabel('What does the customer dispute?')).toHaveValue('Half-written note')
  await expect(page).toHaveURL(/#BROOK$/)
})

test('two tabs do not overwrite each other, even before one hears about the other', async ({ context, page }) => {
  // The second tab never receives the browser's notice, as when both save at the same moment.
  const late = await context.newPage()
  await late.addInitScript(() => window.addEventListener('storage', (e) => e.stopImmediatePropagation(), true))
  await late.goto('./#EAST')
  await button(late, 'Record a payment promise').click()
  await late.getByLabel('Customer will pay on').fill('2026-12-20')

  await row(page, 'EAST').click()
  await button(page, 'Mark payment received').click()
  await page.getByLabel('Bank or remittance reference').fill('WIRE-778')
  await page.getByLabel('The full $9,000 arrived').check()
  await save(page)

  await save(late)
  await expect(late.getByRole('status')).toContainText('Not saved. East was changed in another tab.')
  await expect(late.getByTestId('total-paid')).toHaveText('$9,000')
  await button(late, 'Cancel').click()

  await late.goto('./#BROOK')
  await button(late, 'Record a payment promise').click()
  await late.getByLabel('Customer will pay on').fill('2026-12-20')
  await save(late)
  await late.reload()
  await expect(late.getByTestId('total-paid')).toHaveText('$9,000')
  await expect(late.getByTestId('total-promised')).toHaveText('$7,800')
})

test('two tabs saving at the same instant keep both entries', async ({ context, page }) => {
  const other = await context.newPage()
  await other.goto('./')
  for (const [tab, id] of [[page, 'EAST'], [other, 'BROOK']] as const) {
    await row(tab, id).click()
    await button(tab, 'Record a payment promise').click()
    await tab.getByLabel('Customer will pay on').fill('2026-12-20')
  }
  const at = Date.now() + 700
  await Promise.all([page, other].map((tab) => tab.evaluate((time) => new Promise<void>((done) => {
    const wait = () => {
      if (Date.now() < time) return void setTimeout(wait, 0)
      document.querySelector<HTMLElement>('.action-form [type=submit]')!.click()
      done()
    }
    wait()
  }), at)))
  // $6,000 from Crest at the start, plus both new promises.
  for (const tab of [page, other]) await expect(tab.getByTestId('total-promised')).toHaveText('$16,800')
  await page.reload()
  await expect(page.getByTestId('total-promised')).toHaveText('$16,800')
})

test('a reset in one tab reaches the other and stays', async ({ context, page }) => {
  const other = await context.newPage()
  await other.goto('./')
  await row(page, 'BROOK').click()
  await button(page, 'Record a payment promise').click()
  await page.getByLabel('Customer will pay on').fill('2026-12-20')
  await save(page)
  await expect(other.getByTestId('total-promised')).toHaveText('$7,800')
  answerDialogs(other, true)
  await button(other, 'Reset sample data').click()
  await expect(page.getByTestId('total-promised')).toHaveText('$6,000')
  await page.reload()
  await expect(page.getByTestId('total-promised')).toHaveText('$6,000')
})
