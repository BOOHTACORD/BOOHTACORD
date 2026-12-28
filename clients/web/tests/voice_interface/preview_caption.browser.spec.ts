import { expect, test } from '@playwright/test'

test('participant preview shows mode, full target FPS and live badge without overlap', async ({ page }) => {
  await page.route('**/api/**', route => route.fulfill({ json: {} }))
  await page.goto('/tests/voice_interface/fixture.html?preview=full')
  await page.evaluate(() => (window as any).__voiceFixture.patch({ screen: 'SHARING' }))
  const card = page.getByTestId('participant-screen-preview')
  const label = card.locator('.participant-screen-preview__caption')
  await expect(label).toHaveText('Плавность · Цель: 1080p · 60 FPS')
  for (const [width, scale] of [[296, 100], [246, 100], [246, 150], [246, 200]]) {
    await card.evaluate((element, [width, scale]) => {
      element.style.width = width + 'px'
      document.documentElement.style.fontSize = scale + '%'
    }, [width, scale])
    const layout = await card.evaluate(async element => {
      await document.fonts.ready
      const caption = element.querySelector<HTMLElement>('.participant-screen-preview__caption')!
      const live = element.querySelector<HTMLElement>('.participant-screen-preview__live')!
      const bounds = element.getBoundingClientRect()
      const a = caption.getBoundingClientRect(), b = live.getBoundingClientRect()
      const content = element.querySelector('.screen-preview-placeholder > svg, .participant-screen-preview__play')!
      return {
        readable: caption.scrollWidth <= caption.clientWidth && caption.scrollHeight <= caption.clientHeight,
        inside: a.left >= bounds.left && b.right <= bounds.right && a.bottom <= bounds.bottom,
        apart: a.right <= b.left || a.bottom <= b.top || a.top >= b.bottom,
        unobstructed: Math.max(a.bottom, b.bottom) <= content.getBoundingClientRect().top + 1,
      }
    })
    expect(layout, 'width ' + width + ' at ' + scale + '%').toEqual({
      readable: true, inside: true, apart: true, unobstructed: true,
    })
  }
})

test('narrow roster fits a short name and keeps volume and menu targets clear at larger text', async ({ page }) => {
  await page.route('**/api/**', route => route.fulfill({ json: {} }))
  await page.goto('/tests/voice_interface/fixture.html?preview=full')
  await page.evaluate(() => (window as any).__voiceFixture.patch({
    screen: 'SHARING',
    voiceVolumeParticipants: [{ id: 'peer', accountId: 'no-photo', name: 'qa_load_001', microphoneMuted: true, volume: 100 }],
  }))
  const card = page.getByTestId('participant-screen-preview').locator('..')
  await card.hover()
  for (const scale of [100, 150, 200]) {
    await card.evaluate((row, scale) => {
      row.style.width = '244px'
      document.documentElement.style.fontSize = scale + '%'
    }, scale)
    const toggle = page.getByTestId('voice-nearby-toggle')
    if (scale === 200) {
      await expect(toggle).toBeVisible()
      await toggle.click()
    }
    await expect(card).toBeVisible()
    await card.locator('.participant-name').hover()
    const fit = await card.evaluate(async row => {
      await document.fonts.ready
      const name = row.querySelector<HTMLElement>('.participant-name')!
      const preview = row.querySelector<HTMLElement>('.participant-screen-preview')!
      const hint = preview.querySelector<HTMLElement>('.screen-preview-placeholder__hint')!
      const avatar = row.querySelector<HTMLElement>('.avatar.lg')!
      const range = document.createRange()
      range.selectNodeContents(avatar)
      const initials = range.getBoundingClientRect()
      const circle = avatar.getBoundingClientRect()
      range.selectNodeContents(name)
      const boxes = ['.participant-card-status', 'summary', '.participant-card-menu-trigger']
        .map(selector => row.querySelector(selector)!.getBoundingClientRect())
      const text = name.getBoundingClientRect(), bounds = row.getBoundingClientRect()
      return {
        lines: range.getClientRects().length, full: name.scrollHeight <= name.clientHeight,
        inside: boxes.every(b => b.right <= bounds.right && b.bottom <= bounds.bottom),
        hintInside: hint.getBoundingClientRect().bottom <= preview.getBoundingClientRect().bottom + 1,
        initialsInside: initials.left >= circle.left && initials.right <= circle.right,
        clear: boxes.every(b => b.left >= text.right || b.top >= text.bottom),
        targets: boxes.slice(1).every(b => b.width >= 40 && b.height >= 40),
      }
    })
    expect.soft(fit, 'text scale ' + scale).toMatchObject({ full: true, inside: true, hintInside: true, initialsInside: true, clear: true, targets: true })
    expect.soft(fit.lines).toBeLessThanOrEqual(scale === 100 ? 1 : 2)
  }
})
