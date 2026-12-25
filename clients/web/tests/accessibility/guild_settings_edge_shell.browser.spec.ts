import { expect, test } from '@playwright/test'
import { cancelOf, guildSettingsBody, mountGuildShell, saveOf } from './guild_settings_fixture'
import { assertEdgeContract, assertRingFullyVisible } from './edge_contract_fixture'
import { effectiveOpacity, tabTo } from './action_button_fixture'

// The guild actions on the real shell: qualifying resolved edges in every live state with the
// disabled compositing recorded separately, and whole focus rings with no clipped labels or
// sideways scroll at desktop and 393x852/320x640 root text 200%.

test('the guild actions keep qualifying edges and whole rings in the real shell at desktop and root 200%', async ({ page }) => {
  await page.route('**/api/v1/admin/guild-settings**', route => route.fulfill({ status: 200, contentType: 'application/json', body: guildSettingsBody() }))
  await mountGuildShell(page)
  const name = page.getByLabel('Название гильдии', { exact: true })
  await expect(name).toHaveValue('Тестовая гильдия')
  await expect(page.locator('.guild-settings .action-button')).toHaveCount(2)
  const save = saveOf(page), cancel = cancelOf(page)
  await name.fill('Черновик')
  await assertEdgeContract(save, page, 'guild-save')
  await assertEdgeContract(cancel, page, 'guild-cancel')
  await name.fill('Тестовая гильдия')
  await expect(cancel).toBeDisabled()
  expect(await effectiveOpacity(cancel), 'disabled compositing stays separate').toBeCloseTo(0.48, 2)
  for (const [width, height] of [[393, 852], [320, 640]]) {
    await mountGuildShell(page, { width, height, scale: 2 })
    const input = page.getByLabel('Название гильдии', { exact: true })
    await expect(input).toHaveValue('Тестовая гильдия')
    await input.fill('Черновик')
    const excess = await page.evaluate(() => {
      const root = document.documentElement, panel = document.querySelector<HTMLElement>('.admin-panel')!
      return [root.scrollWidth - root.clientWidth, panel.scrollWidth - panel.clientWidth]
    })
    expect(excess[0], 'no horizontal document overflow').toBeLessThanOrEqual(1)
    expect(excess[1], 'no horizontal scroller overflow').toBeLessThanOrEqual(1)
    expect(await page.evaluate(() => [...document.querySelectorAll('.guild-settings .action-button')].filter(button => button.scrollWidth > button.clientWidth + 2).length), 'no clipped labels').toBe(0)
    await tabTo(page, saveOf(page), `guild-save-${width}`)
    await assertRingFullyVisible(saveOf(page), `guild-save-${width}`)
    await tabTo(page, cancelOf(page), `guild-cancel-${width}`)
    await assertRingFullyVisible(cancelOf(page), `guild-cancel-${width}`)
    expect(await page.evaluate(() => document.querySelector<HTMLElement>('.admin-panel')!.scrollLeft), 'tabbing never scrolls the scroller sideways').toBe(0)
  }
})