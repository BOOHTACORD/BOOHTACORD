import { expect, test } from '@playwright/test'

test('voice dock action row fills desktop and open mobile drawer evenly', async ({ page }, testInfo) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.goto('/')
  await page.evaluate(async () => {
    const { createApp, h } = await import('/node_modules/.vite/deps/vue.js')
    const { default: VoiceDock } = await import('/src/voice/VoiceDock.vue')
    document.body.innerHTML = '<div id="mount"></div>'
    const channel = { id: 'voice-1', name: 'Комната', kind: 'VOICE', position: 0, admissionClosed: false }
    createApp({ render: () => h('aside', { class: 'sidebar', style: 'width:280px' }, [
      h(VoiceDock, {
        class: 'mobile-voice-dock', channel, activeSession: true, error: null,
        activationMode: 'VAD', deafened: false, deafenChanging: false,
        microphoneMuted: false, microphonePermissionDenied: false,
        screenShareState: 'IDLE', state: 'CONNECTED',
      }),
    ]) }).mount('#mount')
  })

  const dock = page.locator('.mobile-voice-dock')
  const row = dock.locator('.voice-actions')
  const buttons = row.locator('.voice-icon-button')
  await expect(dock).toBeVisible()
  await expect(buttons).toHaveCount(4)

  const measure = () => page.evaluate(() => {
    const dock = document.querySelector<HTMLElement>('.mobile-voice-dock')!
    const row = dock.querySelector<HTMLElement>('.voice-actions')!
    const buttons = [...row.querySelectorAll<HTMLElement>('.voice-icon-button')]
    const rect = (element: Element) => {
      const { x, y, width, height } = element.getBoundingClientRect()
      return { x, y, width, height }
    }
    return {
      dock: rect(dock),
      row: rect(row),
      buttons: buttons.map(rect),
      icons: buttons.map(button => rect(button.querySelector('svg')!)),
    }
  })
  const expectEvenRow = (geometry: Awaited<ReturnType<typeof measure>>, minHeight: number) => {
    const widths = geometry.buttons.map(button => button.width)
    expect(Math.max(...widths) - Math.min(...widths)).toBeLessThanOrEqual(1)
    expect(geometry.row.width).toBeGreaterThanOrEqual(geometry.dock.width - 40)
    expect(geometry.buttons[0].x).toBeGreaterThanOrEqual(geometry.row.x - 3)
    expect(geometry.buttons.at(-1)!.x + geometry.buttons.at(-1)!.width).toBeLessThanOrEqual(geometry.row.x + geometry.row.width + 3)
    for (const button of geometry.buttons) expect(button.height).toBeGreaterThanOrEqual(minHeight)
    for (const icon of geometry.icons) {
      expect(icon.width).toBe(20)
      expect(icon.height).toBe(20)
    }
  }

  const desktop = await measure()
  expectEvenRow(desktop, 40)
  await page.screenshot({ path: testInfo.outputPath('voice-dock-width-desktop.png') })
  await page.locator('.sidebar').evaluate(element => element.classList.add('is-open'))
  await page.setViewportSize({ width: 390, height: 844 })
  await expect(dock).toBeVisible()
  const mobile = await measure()
  expectEvenRow(mobile, 44)
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
  await page.screenshot({ path: testInfo.outputPath('voice-dock-width-mobile.png') })
  console.info(`voice-dock-width-geometry=${JSON.stringify({ desktop, mobile })}`)
})

test('one conversation stays reachable across text scale, resize and Escape', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.route('**/api/**', route => route.fulfill({ json: {} }))
  await page.goto('/tests/voice_interface/fixture.html')
  const trigger = page.getByTestId('voice-nearby-toggle')
  const panel = page.getByRole('complementary', { name: 'Разговор рядом' })
  const mic = page.getByRole('button', { name: 'Выключить микрофон', exact: true })
  const leave = page.getByRole('button', { name: 'Выйти из голосового канала', exact: true })
  await expect(page.locator('.sidebar .voice-actions, .voice-room-controls')).toHaveCount(0)
  await expect(page.locator('.voice-actions')).toHaveCount(1)
  await mic.focus()
  await page.setViewportSize({ width: 800, height: 900 })
  await expect(trigger).toBeFocused()
  await trigger.press('Enter')
  await expect(mic).toBeFocused()
  await mic.press('Space')
  await page.keyboard.press('Escape')
  await expect(trigger).toBeFocused()
  await expect(trigger).toContainText('Микрофон выключен')
  await trigger.press('Space')
  await expect(page.locator('[data-state=muted]')).toBeFocused()
  await page.locator('[data-state=muted]').press('Enter')
  await page.setViewportSize({ width: 1440, height: 900 })
  await expect(trigger).toHaveCount(0)
  await expect(mic).toBeFocused()

  for (const scale of [100, 150, 200]) {
    await page.evaluate(scale => { document.documentElement.style.fontSize = scale + '%' }, scale)
    for (const width of [800, 1008, 1024, 1280, 1440, 1920]) {
      await page.setViewportSize({ width, height: 900 })
      const count = width === 800 ? 1 : width === 1008 ? 5 : 10
      await page.evaluate(count => (window as any).__voiceFixture.patch({
        voiceVolumeParticipants: Array.from({ length: count - 1 }, (_, index) => ({
          id: 'peer-' + index, accountId: 'peer-' + index, name: 'Очень длинное имя участника '.repeat(3) + index,
          microphoneMuted: index === 1, speaking: index === 0, volume: 100,
        })),
      }), count)
      await expect(page.getByTestId('participant-card')).toHaveCount(count)
      await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))))
      if (await trigger.isVisible() && !await panel.isVisible()) await trigger.press('Enter')
      await expect(panel).toBeInViewport()
      await expect(mic).toBeInViewport()
      await expect(leave).toBeInViewport()
      await expect(page.locator('.participant-voice-placeholder')).toHaveCount(0)
      const rows = page.getByTestId('voice-participants')
      expect(await rows.evaluate(el => el.scrollWidth <= el.clientWidth + 1)).toBe(true)
      if (count > 1) {
        const name = rows.locator('.participant-name-trigger').first()
        await name.focus()
        const box = (await name.boundingBox())!
        expect(box.x + box.width).toBeLessThanOrEqual((await rows.getByTestId('participant-card-menu-trigger').first().boundingBox())!.x)
      }
      if (await trigger.isVisible()) {
        await leave.focus()
        await leave.press('Escape')
        await expect(trigger).toBeFocused()
      }
    }
  }
  expect(await page.evaluate(() => (window as any).__voiceFixture.events)).toEqual(['microphone', 'microphone'])
})
