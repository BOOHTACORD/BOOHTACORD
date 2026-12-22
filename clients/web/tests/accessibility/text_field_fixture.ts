import { type Locator, type Page } from '@playwright/test'

export const createPermissions = { 'category.create': true, 'category.delete': false, 'channel.text.create': true, 'channel.text.delete': false, 'channel.voice.create': true, 'channel.voice.delete': false }

export interface FocusVisual {
  focusVisible: boolean
  outlineStyle: string
  outlineWidth: string
  outlineColor: string
  boxShadow: string
  borderColor: string
}

export interface MountOptions {
  categories?: Array<{ id: string; name: string; position: number; channels: unknown[] }>
  permissions?: typeof createPermissions
  width?: number
  height?: number
  scale?: number
}

// Real production create form, mounted exactly like the workspace consumes it.
export async function mountCreateForm(page: Page, options: MountOptions = {}): Promise<void> {
  const { categories = [], permissions = createPermissions, width = 1363, height = 936, scale = 1 } = options
  await page.setViewportSize({ width, height })
  await page.goto('/')
  await page.evaluate(async ({ scale, permissions, categories }) => {
    const { createApp, h, createPinia } = await import('/tests/browser_runtime/fixture_dependencies.ts')
    const { default: Actions } = await import('/src/channel/member_topology/ChannelTopologyActions.vue')
    document.body.innerHTML = '<div id="mount"></div>'
    document.documentElement.style.fontSize = `${16 * scale}px`
    createApp({ render: () => h(Actions, { accountId: 'qa-fixture', voicePresence: null, topology: { revision: 1, categories }, permissions }) }).use(createPinia()).mount('#mount')
  }, { scale, permissions, categories })
}

export async function openCreateDialog(page: Page, kind: 'section' | 'channel'): Promise<Locator> {
  await page.getByRole('button', { name: 'Создать раздел или канал', exact: true }).click()
  return kind === 'section'
    ? page.getByRole('dialog', { name: 'Создать раздел', exact: true })
    : page.getByRole('dialog', { name: 'Создать канал', exact: true })
}

export async function focusVisual(control: Locator): Promise<FocusVisual> {
  return control.evaluate(element => {
    const style = getComputedStyle(element)
    return { focusVisible: element.matches(':focus-visible'), outlineStyle: style.outlineStyle, outlineWidth: style.outlineWidth, outlineColor: style.outlineColor, boxShadow: style.boxShadow, borderColor: style.borderColor }
  })
}

// The dialog's containModalTab moves focus programmatically on every Tab, so the
// keyboard walk must tab repeatedly until the real target holds focus.
export async function keyboardTo(page: Page, control: Locator, tag: string): Promise<FocusVisual> {
  await control.evaluate((element, tag) => element.setAttribute('data-qa-focus-target', tag), tag)
  for (let step = 0; step < 16; step++) {
    await page.keyboard.press('Tab')
    if (await page.evaluate(tag => document.activeElement?.matches(`[data-qa-focus-target="${tag}"]`), tag)) return focusVisual(control)
  }
  throw new Error(`Tab never reached ${tag}`)
}

function channel(value: number): number {
  const scaled = value / 255
  return scaled <= 0.04045 ? scaled / 12.92 : ((scaled + 0.055) / 1.055) ** 2.4
}

export function luminance(rgb: number[]): number {
  return 0.2126 * channel(rgb[0]!) + 0.7152 * channel(rgb[1]!) + 0.0722 * channel(rgb[2]!)
}

export function contrastRatio(a: number[], b: number[]): number {
  const [higher, lower] = [luminance(a), luminance(b)].sort((first, second) => second - first)
  return (higher! + 0.05) / (lower! + 0.05)
}

export function parseRgb(value: string): number[] {
  const trimmed = value.trim()
  if (trimmed.startsWith('#')) {
    const hex = trimmed.slice(1)
    const full = hex.length === 3 ? hex.split('').map(character => character + character).join('') : hex
    return [0, 2, 4].map(start => parseInt(full.slice(start, start + 2), 16))
  }
  return (trimmed.match(/\d+/g) ?? []).slice(0, 3).map(Number)
}

export function captureBodies(page: Page): { bodies: string[]; wait: (count?: number) => Promise<string[]> } {
  const bodies: string[] = []
  page.on('request', request => {
    if (request.method() === 'POST' && new URL(request.url()).pathname === '/api/v1/categories') bodies.push(request.postData() ?? '')
  })
  return { bodies, wait: async (count = 1) => { while (bodies.length < count) await page.waitForTimeout(25); return bodies } }
}

export async function readTokens(page: Page): Promise<Record<string, string>> {
  return page.evaluate(() => {
    const root = getComputedStyle(document.documentElement)
    const names = ['--gc-focus', '--gc-surface', '--gc-sidebar', '--gc-canvas', '--gc-input', '--gc-surface-selected', '--gc-accent']
    return Object.fromEntries(names.map(name => [name, root.getPropertyValue(name).trim()]))
  })
}