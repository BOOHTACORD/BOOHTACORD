import { writeFile } from 'node:fs/promises'
import { expect, test } from '@playwright/test'
import { open } from '../navigation_density/navigation_fixture'

test.use({ viewport: { width: 800, height: 680 }, deviceScaleFactor: 1.5, reducedMotion: 'reduce' })

for (const kind of ['channels', 'messages']) test('retain keyboard focus when doubling text in ' + kind, async ({ page }, info) => {
  await open(page)
  const list = page.locator('.nav-content')
  if (kind === 'messages') await page.getByRole('button', { name: 'Личные', exact: true }).click()
  const row = list.locator(kind === 'channels' ? '.channel-row .channel-button' : '.direct-message-navigation > .channel-button').last()
  await row.focus()
  await expect(row).toBeInViewport({ ratio: 1 })
  await page.evaluate(async () => {
    document.documentElement.style.fontSize = '200%'
    await document.fonts.ready
    await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))
  })
  await expect(row).toBeFocused()
  await page.screenshot({ path: info.outputPath('focused.png') })
  await writeFile(info.outputPath('focused.aria.txt'), await page.locator('body').ariaSnapshot())
  const bounds = await row.evaluate(button => {
    const row = button.getBoundingClientRect()
    const area = button.closest('.nav-content')!.getBoundingClientRect()
    return { top: row.top - area.top, bottom: area.bottom - row.bottom,
      hit: button.contains(document.elementFromPoint(row.x + row.width / 2, row.y + row.height / 2)) }
  })
  await writeFile(info.outputPath('bounds.json'), JSON.stringify(bounds))
  expect(bounds.top).toBeGreaterThanOrEqual(0)
  expect(bounds.bottom).toBeGreaterThanOrEqual(0)
  expect(bounds.hit).toBe(true)
  await list.evaluate(el => { el.scrollTop = 0 })
  await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))))
  expect(await list.evaluate(el => el.scrollTop)).toBe(0)
})
