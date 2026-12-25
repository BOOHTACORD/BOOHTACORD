import { fileURLToPath } from 'node:url'
import { expect, test } from '@playwright/test'
import { itemNamed, menu, menuEvents, openMenu, setupMenuTest } from './participant_menu_support'

// Packet-2 review correction: the real captures showed the U17 heading and the percent running
// together ("…меня100%"), the slider at half the available inline size and the note touching the
// reset row. These focused cases pin the corrected layout in the real component at 390/1008/1440
// with 100% and 200% root text; captures land in .out/issue-963-packet-2-visual for the receipt.

const COMBOS = [[390, 844], [1008, 745], [1440, 900]] as const

interface Box { left: number; top: number; right: number; bottom: number; width: number; height: number }

async function volumeLayout(page: import('@playwright/test').Page) {
  return page.evaluate(() => {
    const surface = document.querySelector('[data-testid="participant-menu"]') as HTMLElement
    const group = surface.querySelector('[role="group"][aria-label="Звук только для меня"]') as HTMLElement
    const controls = group.querySelector('.participant-volume-controls') as HTMLElement
    const heading = controls.querySelector(':scope > span') as HTMLElement
    const percent = controls.querySelector(':scope > output') as HTMLElement
    const slider = controls.querySelector(':scope > input[type="range"]') as HTMLElement
    const actions = controls.querySelector(':scope > .participant-volume-actions') as HTMLElement
    const note = controls.querySelector(':scope > .participant-volume-note') as HTMLElement
    const rect = (element: Element): Box => {
      const r = element.getBoundingClientRect()
      return { left: r.left, top: r.top, right: r.right, bottom: r.bottom, width: r.width, height: r.height }
    }
    const surfaceBox = surface.getBoundingClientRect()
    const style = getComputedStyle(surface)
    return {
      groupLabel: group.getAttribute('aria-label'),
      groupWidth: group.getBoundingClientRect().width,
      surface: rect(surface),
      content: {
        left: surfaceBox.left + parseFloat(style.borderLeftWidth) + parseFloat(style.paddingLeft),
        right: surfaceBox.right - parseFloat(style.borderRightWidth) - parseFloat(style.paddingRight),
      },
      heading: { box: rect(heading), text: heading.textContent ?? '', overflow: heading.scrollWidth - heading.clientWidth },
      percent: { box: rect(percent), text: percent.textContent ?? '', overflow: percent.scrollWidth - percent.clientWidth },
      slider: rect(slider),
      actions: rect(actions),
      note: { box: rect(note), text: note.textContent ?? '', overflow: note.scrollWidth - note.clientWidth },
      sliders: group.querySelectorAll('input[type="range"]').length,
      menuItems: surface.querySelectorAll('[role="menuitem"]').length,
      sliderInsideMenu: Boolean(slider.closest('[role="menu"]')),
    }
  })
}

function capturePath(width: number, scale: number): string {
  return fileURLToPath(new URL(`../../../../.out/issue-963-packet-2-visual/menu-layout-${width}-root${scale}.png`, import.meta.url))
}

for (const [width, height] of COMBOS) {
  for (const scale of [100, 200] as const) {
    test(`the volume layout keeps separate label and percent boxes, a full-width slider and a spaced note at ${width} root ${scale}`, async ({ page }) => {
      await page.setViewportSize({ width, height })
      await setupMenuTest(page, scale === 200 ? '?scale=200' : '')
      await openMenu(page, 'trigger')
      await expect(menu(page)).toBeVisible()
      const layout = await volumeLayout(page)
      expect(layout.groupLabel).toBe('Звук только для меня')
      expect(layout.heading.text).toBe('Звук только для меня')
      expect(layout.percent.text).toBe('100%')
      expect(layout.note.text.length).toBeGreaterThan(0)
      const verticalGap = layout.percent.box.top - layout.heading.box.bottom
      const horizontalGap = layout.percent.box.left - layout.heading.box.right
      expect(verticalGap >= 4 || horizontalGap >= 4).toBe(true)
      expect(layout.slider.width).toBeGreaterThanOrEqual(layout.groupWidth - 2)
      expect(layout.slider.width).toBeGreaterThan(layout.surface.width / 2)
      expect(Math.abs(layout.slider.left - layout.heading.box.left)).toBeLessThanOrEqual(1)
      expect(layout.note.box.top - layout.actions.bottom).toBeGreaterThanOrEqual(4)
      for (const element of [layout.heading, layout.percent, layout.note]) {
        expect(element.overflow).toBeLessThanOrEqual(1)
        expect(element.box.left).toBeGreaterThanOrEqual(layout.content.left - 0.5)
        expect(element.box.right).toBeLessThanOrEqual(layout.content.right + 0.5)
      }
      expect(layout.sliders).toBe(1)
      expect(layout.sliderInsideMenu).toBe(false)
      expect(layout.menuItems).toBe(4)
      await page.screenshot({ path: capturePath(width, scale) })
      await menu(page).locator('[data-menu-action="kick-voice"]').scrollIntoViewIfNeeded()
      const kickRevealed = await menu(page).locator('[data-menu-action="kick-voice"]').evaluate((element) => {
        const surface = document.querySelector('[data-testid="participant-menu"]')!
        const kick = element.getBoundingClientRect()
        const bounds = surface.getBoundingClientRect()
        return kick.top >= bounds.top - 0.5 && kick.bottom <= bounds.bottom + 0.5 && kick.left >= bounds.left - 0.5 && kick.right <= bounds.right + 0.5
      })
      expect(kickRevealed).toBe(true)
    })
  }
}

test('the profile action keeps its label and the verified captured target identity', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  await setupMenuTest(page)
  await openMenu(page, 'trigger')
  await expect(menu(page)).toHaveAttribute('aria-label', 'Действия с участником owner')
  await expect(itemNamed(page, 'Открыть профиль')).toBeVisible()
  await itemNamed(page, 'Открыть профиль').click()
  expect(await menuEvents(page)).toEqual([{ type: 'open-profile', detail: { accountID: 'qa-target', userID: 'qa-user-1', sessionID: 'qa-session-1', channelID: 'qa-voice-1' } }])
})