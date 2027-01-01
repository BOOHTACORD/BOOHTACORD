import { writeFile } from 'node:fs/promises'
import { test, expect, type Page, type TestInfo } from '@playwright/test'
import { tabTo } from './action_button_fixture'
import { mountCreateForm, openCreateDialog } from './text_field_fixture'
import { open } from '../navigation_density/navigation_fixture'

test.use({ viewport: { width: 800, height: 680 }, deviceScaleFactor: 1.5, reducedMotion: 'reduce' })

async function capture(page: Page, info: TestInfo, state: string) {
  await page.evaluate(() => document.fonts.ready)
  await page.screenshot({ path: info.outputPath(state + '.png') })
  await writeFile(info.outputPath(state + '.aria.txt'), await page.locator('body').ariaSnapshot())
}

test('narrow admin keyboard selection enters the selected inspector at double text', async ({ page }, info) => {
  await page.goto('/')
  const name = 'Обсуждение' + 'Ш'.repeat(48)
  await page.evaluate(async name => {
    const { createApp, h, createPinia } = await import('/tests/browser_runtime/fixture_dependencies.ts')
    const { default: Controls } = await import('/src/channel/AdminTopologyControls.vue')
    document.body.innerHTML = '<div id="mount"></div>'
    document.documentElement.style.fontSize = '200%'
    const categories = [{ id: 'cat', name: 'Команда', position: 0, channels: [
      { id: 'long', name, kind: 'TEXT', position: 0 },
      { id: 'next', name: 'Следующий канал', kind: 'TEXT', position: 1 },
    ] }]
    createApp({ render: () => h(Controls, { accountId: 'qa', categories, revision: 1 }) }).use(createPinia()).mount('#mount')
  }, name)
  const inspector = page.locator('.admin-topology-inspector')
  await tabTo(page, page.getByRole('button', { name: 'Выбрать текстовый канал ' + name }), 'channel')
  await page.keyboard.press('Enter')
  await expect(inspector.locator(':scope > header h3')).toHaveText(name)
  await capture(page, info, 'selection')
  await page.keyboard.press('Tab')
  expect.soft(await inspector.evaluate(node => node.contains(document.activeElement))).toBe(true)
  expect.soft(await inspector.evaluate(el => el.scrollWidth <= el.clientWidth + 1)).toBe(true)
  await tabTo(page, inspector.locator('.admin-topology-danger button[type=submit]'), 'archive')
  await page.keyboard.press('Enter')
  await expect(page.getByRole('dialog')).toBeVisible()
  await capture(page, info, 'archive')
  await page.keyboard.press('Escape')
  await expect(inspector.locator('.admin-topology-danger button[type=submit]')).toBeFocused()
})

test('dialog preserves keyboard access at high pixel density and double text', async ({ page }, info) => {
  await mountCreateForm(page, { width: 800, height: 680, scale: 2,
    permissions: { 'category.create': false, 'category.delete': false, 'channel.text.create': true, 'channel.text.delete': false, 'channel.voice.create': false, 'channel.voice.delete': false },
    categories: [{ id: 'a', name: 'Раздел', position: 0, channels: [] }] })
  const dialog = await openCreateDialog(page, 'channel')
  await expect(dialog).toBeVisible()
  expect.soft(await page.locator('[role="tooltip"]').filter({ hasText: 'Создать раздел или канал' }).count()).toBe(0)
  const field = dialog.getByRole('textbox', { name: 'Название канала' })
  await tabTo(page, field, 'name')
  await page.keyboard.type('Test')
  await capture(page, info, 'focus')
  await tabTo(page, dialog.getByRole('button', { name: 'Создать канал', exact: true }), 'create')
  await expect(dialog.getByRole('button', { name: 'Создать канал', exact: true })).toBeInViewport({ ratio: 1, timeout: 500 })
  await tabTo(page, dialog.getByRole('button', { name: 'Отмена', exact: true }), 'cancel')
  await page.keyboard.press('Enter')
  await expect(dialog).toBeHidden()
})

for (const density of ['compact', 'regular']) test('long navigation rows at doubled text ' + density, async ({ page }, info) => {
  await page.addInitScript(mode => localStorage.setItem('boohtacord:navigation-density:' +
    encodeURIComponent(location.origin) + ':navigation-fixture:v1', mode), density)
  await open(page)
  await expect(page.locator('.app-frame')).toHaveAttribute('data-navigation-density', density)
  await page.setViewportSize({ width: 1280, height: 800 })
  const minimum = await page.locator('.sidebar').evaluate(el => getComputedStyle(el).getPropertyValue('--nav-row-min').trim())
  expect(minimum).toBe(density === 'compact' ? '32px' : '40px')
  const last = page.locator('.nav-content .channel-row .channel-button').last()
  await last.focus()
  await expect(last).toBeInViewport({ ratio: 1 })
  const row = await last.boundingBox()
  expect(row!.height).toBeGreaterThanOrEqual(Number.parseFloat(minimum))
  await page.setViewportSize({ width: 800, height: 680 })
  await page.evaluate(() => { document.documentElement.style.fontSize = '150%' })
  const menu = page.getByRole('button', { name: 'Действия участника Стример' })
  await menu.focus()
  await expect(menu).toBeInViewport({ ratio: 1 })
  await capture(page, info, 'short')
  await menu.press('Enter')
  await expect(page.getByTestId('result')).toContainText('menu:voice-0')
  const textTransitions = await page.evaluate(async () => {
    document.documentElement.style.fontSize = '200%'
    const resizing = document.documentElement.getAnimations().some(
      effect => effect instanceof CSSTransition && ['font-size', 'line-height'].includes(effect.transitionProperty))
    await document.fonts.ready
    await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))
    return resizing
  })
  expect.soft(textTransitions).toBe(false)
  const nav = page.locator('.nav-content')
  await last.focus()
  await capture(page, info, 'end')
  const stats = await last.evaluate(el => {
    const row = el.getBoundingClientRect()
    const area = el.closest('.nav-content')!.getBoundingClientRect()
    return { top: row.top - area.top, bottom: area.bottom - row.bottom,
      hit: el.contains(document.elementFromPoint(row.x + row.width / 2, row.y + row.height / 2)) }
  })
  expect.soft(stats.top).toBeGreaterThanOrEqual(0)
  expect.soft(stats.bottom).toBeGreaterThanOrEqual(0)
  expect.soft(stats.hit).toBe(true)
  await nav.locator('.channel-row .channel-button').first().focus()
  await capture(page, info, 'top')
  expect.soft(await nav.evaluate(el => el.scrollWidth <= el.clientWidth + 1)).toBe(true)
  const first = nav.locator('.voice-member-row').first()
  await first.scrollIntoViewIfNeeded()
  await expect.soft(first.locator('.voice-member-share')).toBeInViewport({ ratio: 1, timeout: 500 })
  await expect.soft(first.locator('.voice-person-state')).toBeInViewport({ ratio: 1, timeout: 500 })
  await first.locator('.voice-member-profile').press('Enter')
  await expect(page.getByTestId('result')).toContainText('profile:voice-0')
  await page.getByRole('button', { name: 'Личные', exact: true }).click()
  const messages = nav.locator('.direct-message-navigation > .channel-button')
  await expect(messages).toHaveCount(32)
  await messages.last().focus()
  await expect(messages.last()).toBeInViewport({ ratio: 1 })
  await capture(page, info, 'dm-end')
})
