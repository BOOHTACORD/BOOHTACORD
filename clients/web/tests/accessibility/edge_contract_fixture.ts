import { expect, type Locator, type Page } from '@playwright/test'
import { paintOf, type Paint, settlePaint, tabTo } from './action_button_fixture'
import { contrastRatio } from './text_field_fixture'

// Measurement helpers shared by the focused ActionButton browser specs. Contrast is measured
// against what actually renders: the ancestor backgrounds composite on one canvas, the foreground
// comes from the real visible label text (visibility:hidden busy labels are skipped), and text,
// border and ring composite over their stack. The focus rect is the real outline reach, not the label.

export const TEXT_FLOOR = 4.5
export const BOUNDARY_FLOOR = 3

export interface Box { left: number; right: number; top: number; bottom: number }

export interface EdgePaint {
  foreground: number[]; background: number[]; parent: number[]
  border: number[]; borderVisible: boolean; ring: number[]; ringSurface: number[]
}

// The rendered color stack of one control: every ancestor background, the real visible label
// foreground and the border/ring colors, each composited over the stack it actually paints on.
export async function edgePaint(control: Locator): Promise<EdgePaint> {
  return control.evaluate(element => {
    const chain: HTMLElement[] = []
    for (let node: HTMLElement | null = element; node; node = node.parentElement) chain.unshift(node)
    const backgrounds = chain.map(node => getComputedStyle(node).backgroundColor)
    const canvas = document.createElement('canvas'); canvas.width = 1; canvas.height = 1
    const context = canvas.getContext('2d')!
    const composite = (colors: string[]) => {
      context.clearRect(0, 0, 1, 1)
      for (const color of colors) { context.fillStyle = color; context.fillRect(0, 0, 1, 1) }
      return [...context.getImageData(0, 0, 1, 1).data].slice(0, 3)
    }
    const style = getComputedStyle(element)
    const walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT)
    let foreground = style.color
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      const host = node.parentElement!
      if (node.textContent?.trim() && getComputedStyle(host).visibility === 'visible') { foreground = getComputedStyle(host).color; break }
    }
    const inward = parseFloat(style.outlineOffset) < 0
    const parent = composite(backgrounds.slice(0, -1))
    const background = composite(backgrounds)
    return {
      foreground: composite([...backgrounds, foreground]), background, parent,
      border: composite([...backgrounds, style.borderTopColor]),
      borderVisible: style.borderTopStyle !== 'none' && parseFloat(style.borderTopWidth) > 0,
      ring: composite([...(inward ? backgrounds : backgrounds.slice(0, -1)), style.outlineColor]),
      ringSurface: inward ? background : parent,
    }
  })
}

async function walkStates(control: Locator, page: Page, tag: string): Promise<Record<string, { paint: Paint; edge: EdgePaint }>> {
  const states: Record<string, { paint: Paint; edge: EdgePaint }> = {}
  const capture = async (state: string) => { states[state] = { paint: await paintOf(control), edge: await edgePaint(control) } }
  await settlePaint(page, control); await capture('normal')
  await control.hover(); await settlePaint(page, control); await capture('hover')
  await page.mouse.down(); await settlePaint(page, control); await capture('pressed')
  // The press must not fire the real command: the capture guard cancels the click's default
  // form submission and stops the component handlers before mouse up.
  await page.evaluate(() => document.addEventListener('click', event => { event.preventDefault(); event.stopImmediatePropagation() }, { capture: true, once: true }))
  await page.mouse.up()
  await tabTo(page, control, tag); await settlePaint(page, control); await capture('focus')
  return states
}

export async function assertEdgeContract(control: Locator, page: Page, tag: string): Promise<Record<string, number>> {
  const states = await walkStates(control, page, tag)
  const metrics: Record<string, number> = {}
  for (const [state, { edge }] of Object.entries(states)) {
    const text = contrastRatio(edge.foreground, edge.background)
    const fill = contrastRatio(edge.background, edge.parent)
    const border = edge.borderVisible ? contrastRatio(edge.border, edge.parent) : 0
    expect(text, `${tag} ${state} text contrast`).toBeGreaterThanOrEqual(TEXT_FLOOR)
    expect(Math.max(fill, border), `${tag} ${state} boundary against the adjacent surface`).toBeGreaterThanOrEqual(BOUNDARY_FLOOR)
    metrics[`${state}Text`] = text; metrics[`${state}FillBoundary`] = fill; metrics[`${state}BorderBoundary`] = border
  }
  const paints = Object.fromEntries(Object.entries(states).map(([state, value]) => [state, value.paint]))
  expect(paints.hover.backgroundColor !== paints.pressed.backgroundColor || paints.hover.borderTopColor !== paints.pressed.borderTopColor, `${tag} hover and pressed are discernible`).toBe(true)
  expect(paints.normal.backgroundColor !== paints.hover.backgroundColor || paints.normal.borderTopColor !== paints.hover.borderTopColor, `${tag} normal and hover are discernible`).toBe(true)
  expect(paints.focus.outlineStyle, `${tag} focus ring painted`).not.toBe('none')
  metrics.focusRing = contrastRatio(states.focus.edge.ring, states.focus.edge.ringSurface)
  expect(metrics.focusRing, `${tag} ring against the adjacent surface`).toBeGreaterThanOrEqual(BOUNDARY_FLOOR)
  return metrics
}

export async function ringGeometry(button: Locator): Promise<{ ring: Box; clips: Box[]; viewport: Box; focusVisible: boolean }> {
  return button.evaluate(element => {
    const style = getComputedStyle(element)
    const reach = Math.max(0, parseFloat(style.outlineWidth) + parseFloat(style.outlineOffset))
    const rect = element.getBoundingClientRect()
    const ring = { left: rect.left - reach, right: rect.right + reach, top: rect.top - reach, bottom: rect.bottom + reach }
    const clips: Box[] = []
    for (let node: HTMLElement | null = element.parentElement; node; node = node.parentElement) {
      const computed = getComputedStyle(node)
      if (computed.overflow !== 'visible' || computed.overflowX !== 'visible' || computed.overflowY !== 'visible') {
        const box = node.getBoundingClientRect()
        clips.push({ left: box.left, right: box.right, top: box.top, bottom: box.bottom })
      }
    }
    return { ring, clips, viewport: { left: 0, top: 0, right: innerWidth, bottom: innerHeight }, focusVisible: element.matches(':focus-visible') }
  })
}

export async function assertRingFullyVisible(button: Locator, tag: string): Promise<void> {
  const { ring, clips, viewport, focusVisible } = await ringGeometry(button)
  expect(focusVisible, `${tag} keyboard focus paints the ring`).toBe(true)
  expect(ring.top, `${tag} ring top inside viewport`).toBeGreaterThanOrEqual(viewport.top)
  expect(ring.bottom, `${tag} ring bottom inside viewport`).toBeLessThanOrEqual(viewport.bottom)
  expect(ring.left, `${tag} ring left inside viewport`).toBeGreaterThanOrEqual(viewport.left)
  expect(ring.right, `${tag} ring right inside viewport`).toBeLessThanOrEqual(viewport.right)
  expect(clips.length, `${tag} clipping ancestors observed`).toBeGreaterThan(0)
  for (const [index, clip] of clips.entries()) {
    expect(ring.bottom, `${tag} ring bottom inside clipping ancestor ${index}`).toBeLessThanOrEqual(clip.bottom)
    expect(ring.top, `${tag} ring top inside clipping ancestor ${index}`).toBeGreaterThanOrEqual(clip.top)
    expect(ring.right, `${tag} ring right inside clipping ancestor ${index}`).toBeLessThanOrEqual(clip.right)
    expect(ring.left, `${tag} ring left inside clipping ancestor ${index}`).toBeGreaterThanOrEqual(clip.left)
  }
}