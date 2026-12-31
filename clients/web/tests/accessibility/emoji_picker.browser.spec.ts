import { expect, test } from '@playwright/test'

test('emoji focus follows visible rows, stays local and restores the composer caret', async ({ page }) => {
  await page.route('**/emoji_full_catalog.json*', route => route.abort(), { times: 1 })
  await page.goto('/')
  await page.evaluate(async () => {
    const { createApp, h, ref } = await import('/tests/browser_runtime/fixture_dependencies.ts')
    const { default: Picker } = await import('/src/conversation/EmojiPicker.vue')
    const { useComposerInput } = await import('/src/conversation/composer_input/controller.ts')
    localStorage.setItem('boohtacord-recent-emoji', JSON.stringify(['👍', '😀']))
    document.body.innerHTML = '<div id="mount" style="position:fixed;bottom:40px;left:16px;width:calc(100vw - 32px);max-width:560px"></div>'
    createApp({
      setup() {
        const input = ref(null), draft = ref('ab'), picker = ref(null)
        const { addEmoji } = useComposerInput(draft, input, ref(null), () => true)
        return () => h('form', { class: 'message-composer', style: 'justify-content:flex-end; padding:0' }, [
          h('textarea', { ref: input, value: draft.value }),
          h('button', { type: 'button', class: 'attachment-trigger', onClick: () => picker.value.show() }, '+'),
          h(Picker, { ref: picker, onSelect: addEmoji }),
        ])
      },
    }).mount('#mount')
  })
  const press = (key: string) => page.keyboard.press(key)
  const query = page.getByRole('searchbox')
  const results = page.locator('.emoji-results [data-emoji]')
  for (const width of [320, 393, 736, 1440]) {
    await page.setViewportSize({ width, height: 800 })
    const trigger = page.locator(width <= 720 ? '.attachment-trigger' : '.emoji-trigger')
    await trigger.focus()
    await press('Enter')
    await expect(page.locator('.emoji-quick button').first()).toBeFocused()
    await press('Tab')
    await expect(page.locator('.emoji-expand')).toBeFocused()
    await press('Enter')
    await expect(query).toBeFocused()
    if (width === 320) {
      await page.getByRole('button', { name: 'Повторить' }).click()
      await expect(page.getByRole('alert')).toHaveCount(0)
    }
    await expect(page.getByRole('button', { name: 'Показать ещё' })).toBeVisible()
    await expect(page.getByRole('grid', { name: 'Недавние' })).toHaveCount(1)
    await expect(page.getByRole('grid', { name: 'Все emoji' }).getByRole('gridcell')).toHaveCount(120)
    await press('Tab')
    await press('End')
    await press('ArrowRight')
    await expect(page.locator('.emoji-recent button').last()).toBeFocused()
    await press('Tab')
    await expect(results.first()).toBeFocused()
    const columns = await results.evaluateAll(es => es.filter(e => e.getBoundingClientRect().top === es[0].getBoundingClientRect().top).length)
    await press('ArrowDown')
    await expect(results.nth(columns)).toBeFocused()
    await press('Control+End')
    await expect(results.last()).toBeFocused()
    await expect(page.locator('.emoji-results button[data-emoji][tabindex="0"]')).toHaveCount(1)
    if (width === 393) {
      const current = await results.last().innerText()
      await page.setViewportSize({ width: 320, height: 800 })
      await expect.poll(() => results.evaluateAll(es => es.filter(e =>
        e.getBoundingClientRect().top === es[0].getBoundingClientRect().top).length)).toBeLessThan(columns)
      await expect(results.last()).toBeFocused()
      await expect(results.last()).toHaveText(current)
      await page.locator('.emoji-more').click()
      await expect(results.nth(120)).toBeFocused()
      await query.fill('this-will-not-match')
      await expect(page.getByText('Совпадений нет.')).toBeVisible()
      await query.fill('🥑')
      await expect(results).toHaveCount(1)
      await page.setViewportSize({ width, height: 800 })
    }
    // Eleven matches leave the last row short at each tested width.
    await query.fill('snow')
    const rows = page.getByRole('grid', { name: 'Все emoji' }).getByRole('row')
    await expect(rows.nth(1)).toBeVisible()
    const previous = rows.nth(-2).getByRole('gridcell')
    const last = rows.last().getByRole('gridcell')
    const remainder = await last.count()
    expect(remainder).toBeLessThan(await previous.count())
    await previous.last().locator('button').focus()
    await press('ArrowDown')
    await expect(results.last()).toBeFocused()
    await expect(results.last()).toBeInViewport({ ratio: 1 })
    await press('ArrowDown')
    await expect(results.last()).toBeFocused()
    await press('ArrowUp')
    await expect(previous.nth(remainder - 1).locator('button')).toBeFocused()
    await press('Escape')
    await expect(trigger).toBeFocused()
  }
  await page.evaluate(() => {
    Object.defineProperty(window, 'localStorage', { get() { throw new Error('denied') } })
  })
  await page.locator('textarea').evaluate((e: HTMLTextAreaElement) => e.setSelectionRange(1, 1))
  await press('Enter')
  await press('Space')
  await expect(page.locator('textarea')).toHaveValue('a😀b')
  await expect(page.locator('textarea')).toBeFocused()
  expect(await page.locator('textarea').evaluate((e: HTMLTextAreaElement) => e.selectionStart)).toBe(3)
})
