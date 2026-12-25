import { expect, test } from '@playwright/test'
import { accountsBody, memberAccount, mountMemberShell } from './member_save_fixture'
import { ringGeometry } from './edge_contract_fixture'
import { tabTo } from './action_button_fixture'

// Desktop member-directory ring clearance on the real AdminPanel at 1440x900 root 100%: the panel
// scroller clips at its zero-side-padding content edge, so the flush-right header refresh and the
// filter reset each need a real right inset for the 2+3px ring reach — the owner scroll-padding
// only offsets focus scrolling. Both controls are reached through natural Tab walks from a blurred
// start, and the soft checks keep one control's failure from hiding the other's evidence. The
// padded focused-ring captures under .out/member-desktop-ring serve the four-side pixel review.

test('the desktop member directory command controls keep the whole focus ring inside the panel right edge', async ({ page }) => {
  await page.route('**/api/v1/admin/accounts?*', route => route.fulfill({ status: 200, contentType: 'application/json', body: accountsBody([memberAccount()]) }))
  await mountMemberShell(page, { width: 1440, height: 900 })
  await page.getByRole('searchbox', { name: 'Поиск участников' }).fill('member')
  const controls = [
    ['refresh', page.locator('.admin-section-heading > button.action-button--secondary')],
    ['reset', page.locator('.admin-filter-results button.action-button--secondary')],
  ] as const
  for (const [name, control] of controls) {
    await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur())
    const tag = `member-desktop-ring-${name}`
    await tabTo(page, control, tag)
    await expect(control).toBeFocused()
    const { ring, clips, viewport, focusVisible } = await ringGeometry(control)
    const panelRight = await page.locator('.admin-panel--members').evaluate(element => element.getBoundingClientRect().right)
    const box = await control.boundingBox()!
    await page.screenshot({ path: `../../.out/member-desktop-ring/${name}-focus-1440.png`, clip: { x: box.x - 10, y: box.y - 10, width: box.width + 20, height: box.height + 20 } })
    expect.soft(focusVisible, `${tag} keyboard focus paints the ring`).toBe(true)
    expect(clips.length, `${tag} clipping ancestors observed`).toBeGreaterThan(0)
    expect.soft(ring.right, `${tag} ring right inside the panel actual right edge`).toBeLessThanOrEqual(panelRight)
    expect.soft(ring.right, `${tag} ring right inside the viewport`).toBeLessThanOrEqual(viewport.right)
    for (const [index, clip] of clips.entries()) {
      expect.soft(ring.right, `${tag} ring right inside clipping ancestor ${index}`).toBeLessThanOrEqual(clip.right)
      expect.soft(ring.left, `${tag} ring left inside clipping ancestor ${index}`).toBeGreaterThanOrEqual(clip.left)
      expect.soft(ring.top, `${tag} ring top inside clipping ancestor ${index}`).toBeGreaterThanOrEqual(clip.top)
      expect.soft(ring.bottom, `${tag} ring bottom inside clipping ancestor ${index}`).toBeLessThanOrEqual(clip.bottom)
    }
  }
})