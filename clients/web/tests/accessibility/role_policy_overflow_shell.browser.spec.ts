import { expect, test } from '@playwright/test'
import { tabTo } from './action_button_fixture'
import { assertRingFullyVisible } from './edge_contract_fixture'
import { labelMetrics, mountRoleShell, rolePageBody } from './role_policy_shell_fixture'

// The real nested admin scroller at 200% text: every command control keeps a whole unclipped ring,
// the .admin-panel and the role section carry no horizontal excess, tabbing never moves the scroller
// sideways, labels keep natural wraps inside reflowed buttons, the sticky bar stays inside the real
// scrollport with its warning above it, and the warning's visible text keeps every line box inside
// its own notice instead of spilling past it.

const CONTROLS = [['role-refresh', 'Обновить'], ['role-defaults', 'По умолчанию'], ['role-cancel', 'Отменить'], ['role-save', 'Сохранить']] as const

for (const [width, height] of [[393, 852], [320, 640]]) test(`role command controls keep whole rings and a still scroller at ${width}x${height} root 200%`, async ({ page }) => {
  await page.route('**/api/v1/admin/roles**', route => route.fulfill({ status: 200, contentType: 'application/json', body: rolePageBody(false) }))
  await mountRoleShell(page, { width, height, scale: 2 })
  await page.getByRole('checkbox', { name: 'Создавать текстовые каналы' }).check()
  await page.getByRole('button', { name: 'Роли', exact: true }).focus()
  const panel = page.locator('.admin-panel')
  const section = page.locator('.role-permissions')
  expect(await panel.evaluate(el => el.scrollWidth - el.clientWidth), 'the admin scroller carries no horizontal excess').toBeLessThanOrEqual(1)
  for (const [tag, name] of CONTROLS) {
    const control = page.getByRole('button', { name, exact: true })
    await tabTo(page, control, tag)
    await assertRingFullyVisible(control, `${tag}-${width}`)
    expect(await panel.evaluate(el => el.scrollLeft), 'tabbing never scrolls the admin scroller sideways').toBe(0)
    const label = await labelMetrics(control)
    expect(label.fits, `${name} label stays inside its control`).toBe(true)
    expect(label.lines, `${name} label keeps natural line breaks`).toBeLessThanOrEqual(2)
  }
  expect(await section.evaluate(el => el.scrollWidth - el.clientWidth), 'the role section carries no horizontal excess').toBeLessThanOrEqual(1)
  expect(await section.evaluate(el => el.getBoundingClientRect().width - el.closest('.admin-panel')!.clientWidth), 'the role section fits the admin scroller').toBeLessThanOrEqual(1)
  const notice = page.locator('.role-permission-notice')
  await expect(notice).toBeVisible()
  const warning = await notice.evaluate(el => {
    const span = el.querySelector('span')!
    const range = document.createRange(); range.selectNodeContents(span)
    const rects = [...range.getClientRects()].filter(rect => rect.width > 0 && rect.height > 0)
    const box = el.getBoundingClientRect(); const style = getComputedStyle(el)
    const left = box.left + parseFloat(style.borderLeftWidth) + parseFloat(style.paddingLeft)
    const right = box.right - parseFloat(style.borderRightWidth) - parseFloat(style.paddingRight)
    const top = box.top + parseFloat(style.borderTopWidth) + parseFloat(style.paddingTop)
    const bottom = box.bottom - parseFloat(style.borderBottomWidth) - parseFloat(style.paddingBottom)
    return { lines: rects.length, contained: rects.every(rect => rect.left >= left - 1 && rect.right <= right + 1 && rect.top >= top - 1 && rect.bottom <= bottom + 1) }
  })
  expect(warning.lines, 'the warning text renders at least one line').toBeGreaterThan(0)
  expect(warning.contained, 'the visible warning text stays inside its own notice').toBe(true)
})

test('the sticky action bar stays pinned in the real scroller after a desktop-to-mobile resize', async ({ page }) => {
  await page.route('**/api/v1/admin/roles**', route => route.fulfill({ status: 200, contentType: 'application/json', body: rolePageBody(false) }))
  await mountRoleShell(page, { width: 1363, height: 936 })
  await page.setViewportSize({ width: 393, height: 852 }); await page.evaluate(() => { document.documentElement.style.fontSize = '32px' })
  await page.getByRole('checkbox', { name: 'Создавать текстовые каналы' }).check()
  const save = page.locator('.role-policy-actions .action-button--primary')
  await tabTo(page, save, 'role-resized-ring')
  await assertRingFullyVisible(save, 'role-resized-ring-393x852-200')
  const facts = await page.evaluate(() => {
    const panel = document.querySelector('.admin-panel')!
    const bar = document.querySelector('.role-policy-actions')!
    return { overflowX: getComputedStyle(panel).overflowX, scrollTop: panel.scrollTop, scrollLeft: panel.scrollLeft,
      barBottom: bar.getBoundingClientRect().bottom, panelBottom: panel.getBoundingClientRect().bottom }
  })
  expect(facts.overflowX, 'the real scroll context is the nested admin scroller').toBe('auto')
  expect(facts.scrollTop, 'the real scroller moved vertically to reveal the control').toBeGreaterThan(0)
  expect(facts.scrollLeft, 'the resized scroller never moves sideways').toBe(0)
  expect(facts.barBottom, 'the sticky bar stays inside the scroller bottom').toBeLessThanOrEqual(facts.panelBottom + 1)
})