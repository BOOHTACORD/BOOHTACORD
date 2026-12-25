import { type Locator, type Page } from '@playwright/test'

export interface Paint {
  color: string
  backgroundColor: string
  borderTopColor: string
  borderTopWidth: string
  borderTopStyle: string
  outlineStyle: string
  outlineWidth: string
  outlineColor: string
  outlineOffset: string
  minHeight: string
}

const TOKEN_NAMES = [
  '--gc-focus', '--gc-surface', '--gc-sidebar', '--gc-canvas', '--gc-input',
  '--gc-surface-selected', '--gc-surface-raised', '--gc-surface-hover',
  '--gc-accent', '--gc-accent-hover', '--gc-accent-pressed', '--gc-on-accent',
  '--gc-danger', '--gc-danger-solid', '--gc-on-danger', '--gc-danger-text',
  '--gc-text-primary', '--gc-text-secondary', '--gc-border-control',
]

export async function readAllTokens(page: Page): Promise<Record<string, string>> {
  return page.evaluate(names => {
    const root = getComputedStyle(document.documentElement)
    return Object.fromEntries(names.map(name => [name, root.getPropertyValue(name).trim()]))
  }, TOKEN_NAMES)
}

export async function paintOf(control: Locator): Promise<Paint> {
  return control.evaluate(element => {
    const style = getComputedStyle(element)
    return {
      color: style.color, backgroundColor: style.backgroundColor,
      borderTopColor: style.borderTopColor, borderTopWidth: style.borderTopWidth, borderTopStyle: style.borderTopStyle,
      outlineStyle: style.outlineStyle, outlineWidth: style.outlineWidth, outlineColor: style.outlineColor, outlineOffset: style.outlineOffset,
      minHeight: style.minHeight,
    }
  })
}

// The foundation transition defers a state change's new paint: a same-frame capture measures the
// transition start value. Wait the control's own computed transition completion, bounded, then a frame.
export async function settlePaint(page: Page, control?: Locator): Promise<void> {
  const dwell = control ? await control.evaluate(element => { const style = getComputedStyle(element); const ms = (value: string) => Math.max(0, ...value.split(',').map(part => part.trim().endsWith('ms') ? parseFloat(part) : parseFloat(part) * 1000)); return Math.max(ms(style.transitionDuration), ms(style.transitionDelay)) + 20 }) : 32
  await page.waitForTimeout(dwell); await page.evaluate(() => new Promise<void>(resolve => requestAnimationFrame(() => resolve())))
}

// The effective opacity chain decides disabled compositing; disabled states are recorded
// separately and never asserted as active-text contrast.
export async function effectiveOpacity(control: Locator): Promise<number> {
  return control.evaluate(element => {
    let opacity = 1
    for (let node: HTMLElement | null = element; node; node = node.parentElement) opacity *= Number(getComputedStyle(node).opacity)
    return opacity
  })
}

// The real administrator topology surface: tree + inspector + danger zone with the actual
// AdminTextArchive/AdminVoiceClose forms, mounted exactly like the admin panel consumes it.
export async function mountAdminTopology(page: Page, options: { width?: number; height?: number; scale?: number } = {}): Promise<void> {
  const { width = 1363, height = 936, scale = 1 } = options
  await page.setViewportSize({ width, height })
  await page.goto('/')
  await page.evaluate(async scale => {
    const { createApp, h, createPinia } = await import('/tests/browser_runtime/fixture_dependencies.ts')
    const { default: Controls } = await import('/src/channel/AdminTopologyControls.vue')
    document.body.innerHTML = '<div id="mount"></div>'
    document.documentElement.style.fontSize = `${16 * scale}px`
    const categories = [{ id: 'cat-a', name: 'Игры', position: 0, channels: [
      { id: 'text-a', name: 'Чат команды', kind: 'TEXT', position: 0 },
      { id: 'voice-a', name: 'Команда', kind: 'VOICE', position: 1, admissionClosed: false },
    ] }]
    createApp({ render: () => h(Controls, { accountId: 'qa-fixture', categories, revision: 7 }) }).use(createPinia()).mount('#mount')
  }, scale)
}

export async function selectTextChannel(page: Page): Promise<Locator> {
  await page.getByRole('button', { name: 'Выбрать текстовый канал Чат команды', exact: true }).click()
  return page.locator('.admin-topology-danger')
}

export async function mountConfirmation(page: Page): Promise<void> {
  await page.goto('/')
  await page.evaluate(async () => {
    const { createApp, h, ref } = await import('/tests/browser_runtime/fixture_dependencies.ts')
    const { default: Confirmation } = await import('/src/channel/AdminConfirmation.vue')
    document.body.innerHTML = '<main><button id="trigger">Архивировать канал</button><div id="mount"></div></main>'
    const confirmation = ref<{ ask: (message: string) => Promise<boolean> } | null>(null)
    const qa = window as unknown as { __qaAsk: (message: string) => Promise<boolean> | undefined }
    qa.__qaAsk = message => confirmation.value?.ask(message)
    createApp({ render: () => h(Confirmation, { ref: confirmation, id: 'qa-action-button', title: 'Подтвердите действие', confirmLabel: 'Архивировать' }) }).mount('#mount')
    document.querySelector('#trigger')!.addEventListener('click', () => { void qa.__qaAsk('Архивировать «Чат команды»?') })
  })
}

// The admin inspector places the danger submit deep in the tab order, so the walk budget
// is larger than the context-menu fixture's; Tab must end on the real target.
export async function tabTo(page: Page, control: Locator, tag: string, maxSteps = 48): Promise<void> {
  await control.evaluate((element, tag) => element.setAttribute('data-qa-focus-target', tag), tag)
  for (let step = 0; step < maxSteps; step++) {
    await page.keyboard.press('Tab')
    if (await page.evaluate(tag => document.activeElement?.matches(`[data-qa-focus-target="${tag}"]`), tag)) return
  }
  throw new Error(`Tab never reached ${tag}`)
}

// The backward companion of tabTo: the real keyboard walk back from a deep target, so the ring
// contract observes the top-fold alignment a Shift+Tab landing actually produces.
export async function shiftTabTo(page: Page, control: Locator, tag: string, maxSteps = 24): Promise<void> {
  await control.evaluate((element, tag) => element.setAttribute('data-qa-focus-target', tag), tag)
  for (let step = 0; step < maxSteps; step++) {
    await page.keyboard.press('Shift+Tab')
    if (await page.evaluate(tag => document.activeElement?.matches(`[data-qa-focus-target="${tag}"]`), tag)) return
  }
  throw new Error(`Shift+Tab never reached ${tag}`)
}

export { contrastRatio, parseRgb, luminance, mountCreateForm, openCreateDialog, createPermissions } from './text_field_fixture'