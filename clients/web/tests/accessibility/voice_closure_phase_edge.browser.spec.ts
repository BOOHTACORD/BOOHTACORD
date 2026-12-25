import { expect, test } from '@playwright/test'
import { assertEdgeContract, assertRingFullyVisible } from './edge_contract_fixture'
import { tabTo } from './action_button_fixture'
import { closurePayload, expandTechnicalDetails, mountPhasePanel, phaseButtonOf, phaseRegionOf, rectOf, routeClosure, routeTraps, selectChannel, visibleLabelOf } from './voice_closure_phase_fixture'

// Issue #965 U18 B packet 1: the phase evidence now renders behind the collapsed «Технические
// сведения» details, so the exact #952 text assertions are reached through an explicit expansion
// and the no-overflow gates below additionally measure the expanded evidence at every width.

// Issue #952 packet-3g root-200: the reserved busy pair keeps the phase control's box stable, the
// visible label renders fully inside it and the real focus ring stays whole at 1440, 393x852 and
// 320x640 with 200% root text, while the active text keeps at least 4.5 and the boundary and ring
// at least 3 in every live state. No horizontal document or scroller overflow appears at any width.

const widths = [
  { width: 1440, height: 900, scale: 1, tag: '1440 desktop' },
  { width: 393, height: 852, scale: 2, tag: '393x852 root200' },
  { width: 320, height: 640, scale: 2, tag: '320x640 root200' },
]

for (const { width, height, scale, tag } of widths) {
  test(`the phase control keeps a stable reserved box, a visible label and a whole ring at ${tag}`, async ({ page }) => {
    const traps = await routeTraps(page)
    const closure = await routeClosure(page)
    await mountPhasePanel(page, { width, height, scale })
    await selectChannel(page, 'Голосовой А')
    const control = phaseButtonOf(page)
    const region = phaseRegionOf(page)
    await expect(control).toBeVisible()
    await expect.poll(() => closure.requests.length).toBe(1)
    closure.release('voice-a')
    await expandTechnicalDetails(region)
    await expect(region.getByText('Комната пуста: не подтверждено')).toBeVisible()
    const idle = await rectOf(control)
    expect(await visibleLabelOf(control)).toBe('Проверить серверные фазы')
    const fit = await control.evaluate(element => {
      const visible = [...element.querySelectorAll('.action-button__label')].filter(span => getComputedStyle(span).visibility === 'visible')
      return { button: element.scrollWidth - element.clientWidth, label: Math.max(0, ...visible.map(span => span.scrollWidth - span.clientWidth)) }
    })
    expect(fit.button, 'the control has no nested horizontal overflow').toBeLessThanOrEqual(1)
    expect(fit.label, 'the visible label fits its reserved box').toBeLessThanOrEqual(1)
    const excess = await page.evaluate(() => {
      const root = document.documentElement, panel = document.querySelector<HTMLElement>('.admin-panel')!
      return [root.scrollWidth - root.clientWidth, panel.scrollWidth - panel.clientWidth]
    })
    expect(excess[0], 'no horizontal document overflow').toBeLessThanOrEqual(1)
    expect(excess[1], 'no horizontal scroller overflow').toBeLessThanOrEqual(1)
    await assertEdgeContract(control, page, tag)
    await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur())
    await tabTo(page, control, tag)
    await expect(control).toBeFocused()
    await assertRingFullyVisible(control, tag)
    await control.evaluate(element => element.click())
    await expect.poll(() => closure.requests.length).toBe(2)
    const held = await rectOf(control)
    expect.soft(Math.abs(held.width - idle.width)).toBeLessThanOrEqual(1, `${tag} busy width stays reserved`)
    expect.soft(Math.abs(held.height - idle.height)).toBeLessThanOrEqual(1, `${tag} busy height stays reserved`)
    expect(await visibleLabelOf(control)).toBe('Проверяем…')
    closure.release('voice-a', closurePayload({ revocations: 2, roomEmpty: true }))
    await expect(region.getByText('Комната пуста: подтверждено SFU')).toBeVisible()
    expect(traps.mutations, `${tag} zero mutations`).toHaveLength(0)
    expect(traps.topology, `${tag} zero topology GETs`).toBe(0)
  })
}