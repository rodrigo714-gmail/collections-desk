import AxeBuilder from '@axe-core/playwright'
import { expect, test, type Page } from '@playwright/test'

const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })
const check = async (page: Page, where: string) => {
  const { violations } = await new AxeBuilder({ page }).analyze()
  expect(violations.map((v) => `${v.id}: ${v.nodes[0]?.target}`), where).toEqual([])
}

test('queue, empty states and notices have no known accessibility problems', async ({ page }) => {
  await page.goto('./')
  await check(page, 'queue')
  await page.getByLabel('Find customer').fill('zzz')
  await check(page, 'no matches')
  await button(page, 'Show all resolved').click()
  await check(page, 'all resolved')
  await page.evaluate(() => localStorage.setItem('collections-desk/v1', '{broken'))
  await page.reload()
  await check(page, 'damaged data notice')
})

test('every form, with its errors, has no known accessibility problems', async ({ page }) => {
  const forms: [invoice: string, name: string][] = [
    ['BROOK', 'Log a follow-up'], ['BROOK', 'Set next action or owner'], ['BROOK', 'Record a payment promise'], ['BROOK', 'Mark a dispute'],
    ['ASTER', 'Settle the dispute'], ['EAST', 'Mark payment received'], ['EAST', 'Close without payment'],
  ]
  for (const [invoice, name] of forms) {
    await page.goto(`./?${name}#${invoice}`)
    await button(page, name).last().click()
    await page.locator('form textarea, form [type=text]').first().fill('')
    await button(page, 'Save').click()
    await check(page, `${invoice}, ${name}`)
  }
  // This form needs a planned action first.
  await page.goto('./#ASTER')
  await button(page, 'Set next action or owner').first().click()
  await button(page, 'Save').click()
  await button(page, 'Mark planned action done').click()
  await button(page, 'Save').click()
  await check(page, 'Mark planned action done')
})
