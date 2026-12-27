// Spec-side helpers shared by the navigation browser specs; the app-side fixture is fixture.html + fixture.ts.
import { expect, type Page } from '@playwright/test'

export const longName = 'Обсуждение очень длинного названия канала для совместной работы'
export async function open(page: Page, member = false, density = false) {
  await page.route('**/api/v1/**', route => route.fulfill({ json: { members: [] } }))
  await page.goto(`/tests/navigation_density/fixture.html?member=${member ? 1 : 0}${density ? '&density' : ''}`)
  await expect(page.locator('.channel-row')).toHaveCount(36)
  await page.evaluate(() => document.fonts.ready)
}
export async function geometry(page: Page) {
  return page.evaluate(() => {
    const nav = document.querySelector<HTMLElement>('.nav-content')!
    const bounds = (selector: string) => { const r = document.querySelector(selector)!.getBoundingClientRect(); return { x: r.x, y: r.y, width: r.width, height: r.height, bottom: r.bottom } }
    return { viewport: { width: innerWidth, height: innerHeight }, row: bounds('.channel-row'), category: bounds('.channel-category h2'), list: bounds('.nav-content'), dock: bounds('.voice-dock'), footer: bounds('.user-footer'),
      scrolls: [...document.querySelectorAll<HTMLElement>('.sidebar *')].filter(el => ['auto','scroll'].includes(getComputedStyle(el).overflowY) && el.scrollHeight > el.clientHeight + 1).map(el => el.className), horizontal: nav.scrollWidth > nav.clientWidth + 1, documentOverflow: document.documentElement.scrollWidth > innerWidth + 1 }
  })
}
