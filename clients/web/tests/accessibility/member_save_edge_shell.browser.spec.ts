import { expect, test } from '@playwright/test'
import { accountsBody, memberAccount, mobileCardSave, mountMemberShell, openMobileCard, visibleSaveLabel } from './member_save_fixture'
import { assertEdgeContract, assertRingFullyVisible } from './edge_contract_fixture'
import { shiftTabTo, tabTo } from './action_button_fixture'

// The migrated mobile save on the real two-member shell: qualifying resolved edges in every live
// state at root text 100%, and whole focus rings from a natural keyboard walk at 393x852 and
// 320x640 root text 200% — no forced centering, no sideways scroll, no clipped labels or
// controls. The mobile card lives outside .admin-table, so the 120ms foundation button transition
// (which the reduced-motion block does not cover) cannot race the immediate capture here.
//
// The walks start from the real controls, with no scrollIntoView: the forward Tab lands on the
// first card's save flush with the scrollport fold (the bottom-edge ring case), and the backward
// Shift+Tab from the deep second-card save lands on the first card's save at the panel top (the
// top-edge case). The members surface min-content chain (summary meta, card actions) fits the 320
// scroller, so neither width overflows sideways and the whole ring stays inside the viewport and
// every clipping ancestor.

test('the mobile member save keeps qualifying edges at mobile root 100%', async ({ page }) => {
  await page.route('**/api/v1/admin/accounts**', route => route.fulfill({ status: 200, contentType: 'application/json', body: accountsBody([memberAccount()]) }))
  await mountMemberShell(page, { width: 393, height: 852 })
  await openMobileCard(page)
  await assertEdgeContract(mobileCardSave(page), page, 'member-save-393')
})

test('the mobile member save keeps whole rings and fits the scroller at mobile root 200%', async ({ page }) => {
  await page.route('**/api/v1/admin/accounts**', route => route.fulfill({ status: 200, contentType: 'application/json', body: accountsBody([memberAccount(), memberAccount({ account_id: '22222222-2222-4222-8222-222222222222', login: 'daria', display_name: 'Дарья' })]) }))
  // U05 sibling clearance and single-line readability are measured at every landing and asserted
  // only after both widths complete, so one width's failure never masks the other's evidence.
  const clearances: Array<{ tag: string; landing: string; gap: number }> = []
  const labelLines: Array<{ tag: string; rects: number }> = []
  for (const [width, height] of [[393, 852], [320, 640]] as const) {
    await mountMemberShell(page, { width, height, scale: 2 })
    await openMobileCard(page, 0)
    const save1 = mobileCardSave(page).nth(0), save2 = mobileCardSave(page).nth(1)
    const tag = `member-save-${width}x${height}-200`
    const voiceToggle = page.locator('.admin-mobile-card').nth(0).locator('.voice-timeout-control > button')
    const measureClearance = async (landing: string) => {
      const saveBox = (await save1.boundingBox())!, voiceBox = (await voiceToggle.boundingBox())!
      clearances.push({ tag, landing, gap: voiceBox.y - (saveBox.y + saveBox.height) })
    }
    const excess = await page.evaluate(() => {
      const root = document.documentElement, panel = document.querySelector<HTMLElement>('.admin-panel')!
      return [root.scrollWidth - root.clientWidth, panel.scrollWidth - panel.clientWidth]
    })
    expect(excess[0], `${width}px no horizontal document overflow`).toBeLessThanOrEqual(1)
    expect(excess[1], `${width}px no horizontal scroller overflow`).toBeLessThanOrEqual(1)
    // Natural forward walk from the real controls above the first card: the save lands flush with
    // the scrollport fold — the bottom-edge ring case.
    await tabTo(page, save1, tag)
    await expect(save1).toBeFocused()
    await assertRingFullyVisible(save1, tag)
    await measureClearance('forward')
    expect(await save1.evaluate(element => {
      const box = element.getBoundingClientRect()
      const range = document.createRange(); range.selectNodeContents(element)
      return box.height >= 44 && [...range.getClientRects()].every(rect => rect.left >= box.left - 1 && rect.right <= box.right + 1 && rect.top >= box.top - 1 && rect.bottom <= box.bottom + 1)
    }), `${tag} the control keeps its full size and the visible label stays inside its box`).toBe(true)
    await expect(visibleSaveLabel(save1)).toHaveText('Сохранить')
    labelLines.push({ tag, rects: await visibleSaveLabel(save1).evaluate(element => element.getClientRects().length) })
    expect(await page.evaluate(() => document.querySelector<HTMLElement>('.admin-panel')!.scrollLeft), `${tag} tabbing never scrolls the scroller sideways`).toBe(0)
    // The second card joins the shell; the deep landing and the backward Shift+Tab walk reproduce
    // the top-edge ring case against the panel top.
    await openMobileCard(page, 1)
    await tabTo(page, save2, `${tag}-deep`)
    await expect(save2).toBeFocused()
    await assertRingFullyVisible(save2, `${tag}-deep`)
    await shiftTabTo(page, save1, tag)
    await expect(save1).toBeFocused()
    await assertRingFullyVisible(save1, tag)
    await measureClearance('backward')
  }
  // The card stacks the voice control back-to-back with the edit block, so the 2+3px ring reach
  // must clear the gray voice button below — the review measured it painting over the ring rows.
  // Soft so every width's landing records its evidence in one run instead of short-circuiting.
  for (const entry of clearances) expect.soft(entry.gap, `${entry.tag} ${entry.landing} landing: the ring reach clears the adjacent voice control`).toBeGreaterThanOrEqual(5)
  for (const entry of labelLines) expect.soft(entry.rects, `${entry.tag}: the visible save label stays on one line at large text`).toBe(1)
})