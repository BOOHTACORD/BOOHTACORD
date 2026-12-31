import { type Locator, type Page, expect, test } from '@playwright/test'
import { edgePaint, TEXT_FLOOR } from './edge_contract_fixture'
import { contrastRatio } from './text_field_fixture'

// The savebar status-only paint rules must stay scoped to the real status child: the migrated
// cancel controls own their labels through the shared component, so the visible label has to
// resolve to the variant foreground and the control typography, while the status span keeps its
// own caption/muted paint and row layout. Measured on the real profile fixture, desktop and 200%.

async function mountProfile(page: Page, options: { width?: number; height?: number; scale?: number } = {}): Promise<void> {
  const { width = 1363, height = 936, scale = 1 } = options
  await page.setViewportSize({ width, height })
  await page.route('**/api/v1/**', route => route.fulfill({ status: 200, contentType: 'application/json', body: '{}' }))
  await page.goto('/')
  await page.evaluate(async scale => {
    const [{ createApp, h, ref }, { default: Component }] = await Promise.all([
      import('/node_modules/.vite/deps/vue.js'),
      import('/src/identity/ProfileSettings.vue'),
    ]) as any
    const profile = ref({ account_id: 'self', login: 'member', display_name: 'Участник', role: 'MEMBER' })
    // Production wrapper reproduced: .main backdrop + workspace-main-panel--profile scrolling shell.
    document.body.innerHTML = '<div class="main" style="height: 100vh"><div class="workspace-main-panel workspace-main-panel--profile" id="mount"></div></div>'
    document.documentElement.style.fontSize = `${16 * scale}px`
    createApp({ render: () => h(Component, { profile: profile.value, loading: false, loadError: null }) }).mount('#mount')
  }, scale)
}

// The real visible label: the first non-hidden text host inside the control; the shared component
// keeps the busy swap in one grid cell and the hidden label must never be measured.
async function labelPaint(button: Locator): Promise<{ labelColor: string; buttonColor: string; labelFont: string; buttonFont: string; lines: number }> {
  return button.evaluate(element => {
    const walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT)
    let label: Element = element
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      if (node.textContent?.trim() && getComputedStyle(node.parentElement!).visibility === 'visible') { label = node.parentElement!; break }
    }
    const buttonStyle = getComputedStyle(element)
    const labelStyle = getComputedStyle(label)
    const range = document.createRange()
    range.selectNodeContents(label)
    const lines = new Set([...range.getClientRects()].filter(r => r.width > 0).map(r => r.top)).size
    return { lines, labelColor: labelStyle.color, buttonColor: buttonStyle.color, labelFont: labelStyle.fontSize, buttonFont: buttonStyle.fontSize }
  })
}

async function tokenResolved(page: Page, property: 'color' | 'fontSize', token: string): Promise<string> {
  return page.evaluate(([prop, name]) => {
    const probe = document.createElement('span')
    probe.style.setProperty(prop === 'fontSize' ? 'font-size' : prop, `var(${name})`)
    document.body.append(probe)
    const value = getComputedStyle(probe)[prop]
    probe.remove()
    return value
  }, [property, token])
}

async function statusChild(bar: Locator): Promise<{ color: string; fontSize: string; flexGrow: string; flexBasis: string }> {
  return bar.locator(':scope > span[role="status"]').evaluate(element => {
    const style = getComputedStyle(element)
    return { color: style.color, fontSize: style.fontSize, flexGrow: style.flexGrow, flexBasis: style.flexBasis }
  })
}

test('the real savebar labels inherit the shared paint while the status child keeps its own', async ({ page }) => {
  await mountProfile(page)
  const nameBar = page.locator('.profile-savebar').first()
  await page.getByRole('textbox', { name: 'Отображаемое имя' }).fill('Черновик имени')
  const nameCancel = nameBar.locator('.action-button--secondary')
  const namePaint = await labelPaint(nameCancel)
  expect(namePaint.labelColor, 'name cancel label keeps the variant foreground').toBe(namePaint.buttonColor)
  expect(namePaint.labelFont, 'name cancel label keeps the control typography').toBe(namePaint.buttonFont)
  const nameStatus = await statusChild(nameBar)
  expect(nameStatus.color, 'status keeps muted paint').toBe(await tokenResolved(page, 'color', '--gc-text-muted'))
  expect(nameStatus.fontSize, 'status keeps caption size').toBe(await tokenResolved(page, 'fontSize', '--gc-text-caption'))
  expect(nameStatus.flexGrow, 'status keeps the flex row').toBe('1')
  const edge = await edgePaint(nameCancel)
  expect(contrastRatio(edge.foreground, edge.background), 'composited label text clears the floor').toBeGreaterThanOrEqual(TEXT_FLOOR)
  expect(edge.background, 'the transparent secondary fill composites onto the adjacent surface').toEqual(edge.parent)
  await nameCancel.focus()
  await expect(nameCancel).toBeFocused()
  await nameCancel.click()
  await expect(page.getByRole('textbox', { name: 'Отображаемое имя' })).toHaveValue('Участник')
  await expect(nameCancel).toBeDisabled()
  await expect(nameBar.locator(':scope > span[role="status"]')).toHaveText('Изменения не внесены')
  const fits = await nameCancel.evaluate(element => {
    const box = element.getBoundingClientRect()
    const range = document.createRange(); range.selectNodeContents(element)
    return [...range.getClientRects()].every(rect => rect.left >= box.left - 1 && rect.right <= box.right + 1 && rect.top >= box.top - 1 && rect.bottom <= box.bottom + 1)
  })
  expect(fits, 'the visible label stays inside the control box').toBe(true)
  await page.getByRole('tab', { name: 'Безопасность' }).click()
  await page.getByRole('textbox', { name: 'Текущий пароль' }).fill('старый-пароль-12345')
  const passwordCancel = page.locator('.profile-savebar .action-button--secondary')
  const passwordPaint = await labelPaint(passwordCancel)
  expect(passwordPaint.labelColor, 'password cancel label keeps the variant foreground').toBe(passwordPaint.buttonColor)
  expect(passwordPaint.labelFont, 'password cancel label keeps the control typography').toBe(passwordPaint.buttonFont)
  await passwordCancel.click()
  await expect(page.getByRole('textbox', { name: 'Новый пароль' })).toHaveValue('')
  await expect(passwordCancel).toBeDisabled()
})

test('the 200% root keeps the status full-row basis and the label parity on the real cancel', async ({ page }) => {
  await mountProfile(page, { width: 393, height: 852, scale: 2 })
  await page.getByRole('textbox', { name: 'Отображаемое имя' }).fill('Черновик')
  const bar = page.locator('.profile-savebar').first()
  const cancel = bar.locator('.action-button--secondary')
  const paint = await labelPaint(cancel)
  expect(paint.labelColor, 'label keeps the variant foreground at 200%').toBe(paint.buttonColor)
  expect(paint.labelFont, 'label keeps control typography at 200%').toBe(paint.buttonFont)
  const status = await statusChild(bar)
  expect(status.color, 'status keeps muted paint at 200%').toBe(await tokenResolved(page, 'color', '--gc-text-muted'))
  expect(status.flexBasis, 'status keeps the mobile full-row basis').toBe('100%')
  await cancel.click()
  await expect(page.getByRole('textbox', { name: 'Отображаемое имя' })).toHaveValue('Участник')
  await expect(cancel).toBeDisabled()
  await page.getByRole('tab', { name: 'Безопасность' }).click()
  expect((await labelPaint(page.locator('.profile-savebar .action-button--secondary'))).lines, 'Отменить must not split mid-word').toBe(1)
})