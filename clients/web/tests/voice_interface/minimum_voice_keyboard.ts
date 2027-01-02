import { expect, test, type Page } from '@playwright/test'

export async function checkMinimumVoiceKeyboard(page: Page, state: string, scale: number) {
  const panel = page.locator('.voice-nearby')
  const trigger = page.getByTestId('voice-nearby-toggle')
  const close = panel.locator('.near-close')
  const viewport = await page.evaluate(() => ({
    width: innerWidth, height: innerHeight, font: getComputedStyle(document.documentElement).fontSize,
  }))
  expect(viewport).toEqual({ width: 320, height: 640, font: scale === 200 ? '32px' : '16px' })
  await trigger.focus()
  await page.keyboard.press('Tab')
  await expect(close).toBeFocused()
  await expect(close).toBeInViewport()
  await page.keyboard.press('Shift+Tab')
  await expect(trigger).toBeFocused()
  const regions = await panel.evaluate(root => [...root.querySelectorAll<HTMLElement>('*')]
    .filter(node => node.clientHeight && node.scrollHeight > node.clientHeight + 1 &&
      /auto|scroll/.test(getComputedStyle(node).overflowY))
    .map(node => ({ class: node.className, height: node.clientHeight, content: node.scrollHeight })))
  console.log(state, viewport, { regions, Tab: 'near-close', shiftTab: 'near-trigger', axe: 'clear' })
  if (state === 'JOINING') {
    await expect(panel).toContainText('Подключаемся к голосовому каналу')
    await expect(page.locator('.voice-prejoin-actions button:disabled')).toHaveCount(2)
    await close.click()
    await expect(trigger).toBeFocused()
    const room = page.getByRole('region', { name: 'Подключение к голосовому каналу', exact: true })
    await page.keyboard.press('Shift+Tab')
    await expect(room).toBeFocused()
    await expect(room).toBeInViewport()
    const size = await room.evaluate(node => ({ height: node.clientHeight, content: node.scrollHeight }))
    console.log('Joining room', size, 'Shift+Tab from nearby toggle')
    if (size.content > size.height) {
      await page.keyboard.press('PageDown')
      await expect.poll(() => room.evaluate(node => node.scrollTop)).toBeGreaterThan(0)
    }
    await page.screenshot({ path: test.info().outputPath(`room-focus-320x640-${scale}.png`) })
    await page.keyboard.press('Tab')
    await expect(trigger).toBeFocused()
    await trigger.click()
    return
  }
  await expect(page.locator('.room-wrap')).not.toHaveAttribute('tabindex', '0')
  await page.keyboard.press('Tab')
  await page.keyboard.press('Tab')
  await expect(panel.locator('.participant-name-trigger').first()).toBeFocused()
  const list = panel.locator('.participant-list')
  if (await list.evaluate(node => node.scrollHeight > node.clientHeight + 1)) {
    await page.keyboard.press('PageDown')
    await expect.poll(() => list.evaluate(node => node.scrollTop)).toBeGreaterThan(0)
  }
  const leave = panel.locator('.voice-room-controls__leave')
  for (let i = 0; i < 10 && !await leave.evaluate(node => document.activeElement === node); i++) {
    await page.keyboard.press('Tab')
  }
  await expect(leave).toBeFocused()
  await expect(leave).toBeInViewport()
}
