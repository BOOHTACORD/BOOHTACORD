// The native participant-menu touch companion (issue #963 U09 B): the lifecycle widths are not
// touch-capable, so this opens the catalog's mobile-390 profile (journey/captures.py) as its own
// genuinely touch-capable context on the registered qa_flow account and exercises the real keyboard
// and browser touch entries. The context stays open until the caller closes it — qa_flow is the
// second in-room target the kick boundary fences against.
import assert from 'node:assert/strict'
import { api, channel, expect, login } from '../client_lifecycle/request.mjs'
import { hitProofRecord, outsideTapPoint, rowCenterCovered } from './participant_menu_touch_geometry.mjs'

const MOBILE_390 = { viewport: { width: 390, height: 844 }, isMobile: true, deviceScaleFactor: 3, hasTouch: true }

export async function openTouchParticipantMenu(browser, input, names) {
  const context = await browser.newContext({ ignoreHTTPSErrors: true, ...MOBILE_390 })
  context.setDefaultTimeout(15000)
  const page = await context.newPage()
  try {
    // The registered mobile-390 geometry and touch support are observed before any success is
    // reported: the context must really be the touch-capable 390x844 viewport, never the
    // Playwright default the un-nested width/height options silently fell back to.
    assert.deepEqual(page.viewportSize(), { width: 390, height: 844 })
    assert.equal(await page.evaluate(() => navigator.maxTouchPoints > 0 || 'ontouchstart' in window), true)
    // qa_flow's password derivation lives in the registration acceptance (auth.mjs).
    await login(page, 'qa_flow', input.password + ' é🙂е́ ', input.directory)
    const me = await api(page, '/me')
    // The flow account is the kick boundary's second fenced target: a distinct account and a
    // distinct label from the admin and the member, so no roster selector can match two rows.
    assert.notEqual(me.body.account_id, names.adminAccountId)
    assert.notEqual(me.body.account_id, names.memberAccountId)
    assert.notEqual(me.body.display_name, names.admin)
    assert.notEqual(me.body.display_name, names.member)
    await channel(page, 'VoiceLab')
    await page.getByRole('button', { name: 'Без микрофона', exact: true }).click()
    await expect(page.getByTestId('voice-dock').locator('.voice-status')).toHaveText('Голос подключён', { timeout: 22000 })
    const rail = page.getByTestId('members-panel')
    if (!(await rail.isVisible())) await page.getByRole('button', { name: 'Открыть участников', exact: true }).click()
    // Scoped to the members panel: the participant-card entries carry the same row labels, so a
    // page-wide query would be ambiguous wherever both mount (the packet-3 support rule).
    const rowButton = name => rail.getByRole('button', { name: new RegExp(`^Профиль: ${name} ·`) })
    const trigger = rail.getByRole('button', { name: `Действия участника ${names.member}`, exact: true })
    const menu = page.getByTestId('participant-menu')
    // The keyboard anchor: Shift+F10 on the focused row opens the menu on its first item, and
    // Escape hands focus back to the very row.
    await rowButton(names.member).focus()
    await page.keyboard.press('Shift+F10')
    await expect(menu).toHaveAttribute('aria-label', `Действия с участником ${names.member}`)
    await expect(page.getByRole('menuitem', { name: 'Открыть профиль' })).toBeFocused()
    // The touch account is a plain member: the moderation item never resolves for it.
    await expect(page.getByRole('menuitem', { name: 'Отключить от голоса...' })).toHaveCount(0)
    await page.keyboard.press('Escape')
    await expect(menu).toHaveCount(0)
    await expect(rowButton(names.member)).toBeFocused()
    // The browser touch entry: the always-visible trigger opens on tap, and one genuine outside tap
    // closes the surface; the tapped row then keeps its own real profile action as a normal tap. The
    // roster order varies between runs, so the open menu can cover the admin row's center — the 393
    // lifecycle's observed failure (the default center tap timed out on the row under the menu) —
    // and the browser's touch hit test does not agree with elementFromPoint near the menu's edge
    // (measured: a touch 5px from the menu targeted the menu while elementFromPoint said the row
    // beneath). The dismissal tap therefore stays in the widest clear viewport band, proven by a
    // real elementFromPoint read, and the sanitized record keeps booleans only — never a forced tap.
    await trigger.tap()
    await expect(menu).toBeVisible()
    await page.screenshot({ path: input.directory + '/participant-menu-touch-390.png' })
    const row = rowButton(names.admin)
    const menuBox = await menu.boundingBox()
    const rowBox = await row.boundingBox()
    const viewport = page.viewportSize()
    assert.ok(menuBox !== null && rowBox !== null && viewport !== null, 'the open menu, the target row and the viewport must resolve')
    const tap = outsideTapPoint(menuBox, viewport)
    assert.ok(tap !== null, 'the open menu leaves no clear band for an honest outside tap')
    const hitOutsideMenu = await page.evaluate((point) => {
      const hit = document.elementFromPoint(point.x, point.y)
      const surface = document.querySelector('[data-testid="participant-menu"]')
      return hit !== null && (surface === null || !surface.contains(hit))
    }, tap)
    console.log('participant-menu-touch-hit-proof ' + JSON.stringify(hitProofRecord({
      centerCovered: rowCenterCovered(rowBox, menuBox), hitOutsideMenu,
    })))
    assert.ok(hitOutsideMenu, 'the outside tap point is not proven clear of the open menu')
    await page.touchscreen.tap(tap.x, tap.y)
    await expect(menu).toHaveCount(0)
    // The real 390 members drawer is modal: the scrim tap that dismissed the menu also closed the
    // drawer, so the roster returns through the standard header control before the row's own action.
    if (!(await rail.isVisible())) await page.getByRole('button', { name: 'Открыть участников', exact: true }).click()
    await expect(rail).toBeVisible()
    await row.tap()
    await expect(page.getByTestId('member-popover').getByRole('heading', { name: names.admin, exact: true })).toBeVisible()
    await page.keyboard.press('Escape')
    return { accountId: me.body.account_id, flowName: me.body.display_name, keyboard: true, touch: true, outsideTap: true, close: async () => context.close() }
  } catch (error) {
    await context.close()
    throw error
  }
}