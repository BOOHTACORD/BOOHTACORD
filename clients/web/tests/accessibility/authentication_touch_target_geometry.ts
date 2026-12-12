import { expect } from '@playwright/test'
import type { Locator, Page } from '@playwright/test'

export const MIN_TARGET_PX = 44
const TEXT_CONTAINMENT_TOLERANCE_PX = 1

type HitProbe = {
  width: number
  height: number
  centerHits: boolean
  plus21PxHits: boolean
  minus21PxHits: boolean
}

type Rect = { left: number; right: number; top: number; bottom: number }

export async function measureHitTarget(locator: Locator): Promise<HitProbe> {
  return locator.evaluate((element) => {
    element.scrollIntoView({ block: 'center' })
    const bounds = element.getBoundingClientRect()
    const centerX = bounds.left + bounds.width / 2
    const centerY = bounds.top + bounds.height / 2
    const hits = (x: number, y: number) => {
      const hit = document.elementFromPoint(x, y)
      return hit !== null && (hit === element || element.contains(hit))
    }
    return {
      width: bounds.width,
      height: bounds.height,
      centerHits: hits(centerX, centerY),
      plus21PxHits: hits(centerX, centerY + 21),
      minus21PxHits: hits(centerX, centerY - 21),
    }
  })
}

export function expectTouchTarget(probe: HitProbe, label: string): void {
  expect(probe.width, `${label} width`).toBeGreaterThanOrEqual(MIN_TARGET_PX)
  expect(probe.height, `${label} height`).toBeGreaterThanOrEqual(MIN_TARGET_PX)
  expect(probe.centerHits, `${label} center hit`).toBe(true)
  expect(probe.plus21PxHits, `${label} +21px hit`).toBe(true)
  expect(probe.minus21PxHits, `${label} -21px hit`).toBe(true)
}

async function measureRect(locator: Locator): Promise<Rect> {
  return locator.evaluate((element) => {
    const bounds = element.getBoundingClientRect()
    return { left: bounds.left, right: bounds.right, top: bounds.top, bottom: bounds.bottom }
  })
}

export async function expectActionInsideCard(card: Locator, action: Locator, label: string): Promise<void> {
  const cardRect = await measureRect(card)
  const actionRect = await measureRect(action)
  expect(actionRect.left, `${label} left inside the authentication card`).toBeGreaterThanOrEqual(cardRect.left)
  expect(actionRect.right, `${label} right inside the authentication card`).toBeLessThanOrEqual(cardRect.right)
  expect(actionRect.top, `${label} top inside the authentication card`).toBeGreaterThanOrEqual(cardRect.top)
  expect(actionRect.bottom, `${label} bottom inside the authentication card`).toBeLessThanOrEqual(cardRect.bottom)
}

export async function expectTextInsideButton(button: Locator, label: string): Promise<void> {
  const inside = await button.evaluate((element, tolerance) => {
    const range = document.createRange()
    range.selectNodeContents(element)
    const text = range.getBoundingClientRect()
    const box = element.getBoundingClientRect()
    return text.top >= box.top - tolerance && text.bottom <= box.bottom + tolerance &&
      text.left >= box.left - tolerance && text.right <= box.right + tolerance
  }, TEXT_CONTAINMENT_TOLERANCE_PX)
  expect(inside, `${label} rendered text stays within its own button`).toBe(true)
}

export async function expectNoHorizontalOverflow(page: Page): Promise<void> {
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true)
}
