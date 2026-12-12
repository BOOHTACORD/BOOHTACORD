import { expect, test } from '@playwright/test'
import {
  MIN_TARGET_PX,
  expectActionInsideCard,
  expectNoHorizontalOverflow,
  expectTextInsideButton,
  expectTouchTarget,
  measureHitTarget,
} from './authentication_touch_target_geometry'

const VIEWPORTS = [
  { width: 393, height: 852, minCardHeight: 555, rootFontSize: '' },
  { width: 1440, height: 900, minCardHeight: 583, rootFontSize: '' },
  { width: 320, height: 480, minCardHeight: 555, rootFontSize: '200%' },
] as const

for (const viewport of VIEWPORTS) {
  const textScale = viewport.rootFontSize === '' ? '' : ` with ${viewport.rootFontSize} text`
  test(`auth pointer targets keep a ${MIN_TARGET_PX}×${MIN_TARGET_PX} hit region at ${viewport.width}px${textScale}`, async ({ page }) => {
    await page.setViewportSize({ width: viewport.width, height: viewport.height })
    await page.goto('/tests/password_generation/fixture.html')
    if (viewport.rootFontSize !== '') {
      await page.evaluate((size) => { document.documentElement.style.fontSize = size }, viewport.rootFontSize)
    }
    const card = page.locator('.authentication-card')
    await expect(card).toBeVisible()
    const cardBox = await card.boundingBox()
    expect(cardBox?.height ?? 0).toBeGreaterThanOrEqual(viewport.minCardHeight)

    const recovery = page.locator('.authentication-recovery-toggle')
    const modeToggle = page.locator('.authentication-mode-toggle')

    expectTouchTarget(await measureHitTarget(recovery), 'login recovery')
    expectTouchTarget(await measureHitTarget(modeToggle), 'login switch-mode')
    await expectNoHorizontalOverflow(page)

    await recovery.click()
    await expect(page.locator('.authentication-recovery-details')).toBeVisible()
    expectTouchTarget(await measureHitTarget(recovery), 'recovery disclosure recovery')
    expectTouchTarget(await measureHitTarget(modeToggle), 'recovery disclosure switch-mode')
    await recovery.click()
    await expect(page.locator('.authentication-recovery-details')).toBeHidden()

    await modeToggle.click()
    const generate = page.locator('.authentication-password-generate')
    await expect(generate).toBeVisible()
    expectTouchTarget(await measureHitTarget(recovery), 'registration recovery')
    expectTouchTarget(await measureHitTarget(modeToggle), 'registration switch-mode')
    expectTouchTarget(await measureHitTarget(generate), 'registration generate-password')

    await page.getByLabel('Пароль', { exact: true }).fill('Секретный пароль 1!')
    await generate.click()
    const replace = page.getByRole('button', { name: 'Заменить', exact: true })
    const keep = page.getByRole('button', { name: 'Оставить', exact: true })
    await expect(replace).toBeVisible()
    await expect(keep).toBeVisible()
    expectTouchTarget(await measureHitTarget(replace), 'replacement confirm replace')
    expectTouchTarget(await measureHitTarget(keep), 'replacement confirm keep')
    await expectActionInsideCard(card, replace, 'replacement confirm replace')
    await expectActionInsideCard(card, keep, 'replacement confirm keep')
    await expectNoHorizontalOverflow(page)
    await expectTextInsideButton(page.locator('.authentication-submit'), 'registration submit')
  })
}

test('auth card grows naturally without clipping or overflow at short height and enlarged text', async ({ page }) => {
  await page.setViewportSize({ width: 393, height: 640 })
  await page.goto('/tests/password_generation/fixture.html')
  await page.locator('.authentication-recovery-toggle').click()
  await expect(page.locator('.authentication-recovery-details')).toBeVisible()

  const card = page.locator('.authentication-card')
  const footer = page.locator('.authentication-registration-footer')
  const submit = page.locator('.authentication-submit')
  const cardBox = await card.boundingBox()
  const footerBox = await footer.boundingBox()
  expect(cardBox?.height ?? 0).toBeGreaterThanOrEqual(555)
  expect((footerBox?.y ?? 0) + (footerBox?.height ?? 0)).toBeLessThanOrEqual((cardBox?.y ?? 0) + (cardBox?.height ?? 0))
  await expectNoHorizontalOverflow(page)
  expectTouchTarget(await measureHitTarget(submit), 'short-height submit')
  expectTouchTarget(await measureHitTarget(page.locator('.authentication-mode-toggle')), 'short-height switch-mode')
  expectTouchTarget(await measureHitTarget(page.locator('.authentication-recovery-toggle')), 'short-height recovery')

  await page.setViewportSize({ width: 393, height: 852 })
  await page.addStyleTag({ content: 'html { font-size: 200%; }' })
  await expectNoHorizontalOverflow(page)
  expectTouchTarget(await measureHitTarget(submit), 'enlarged-text submit')
  expectTouchTarget(await measureHitTarget(page.locator('.authentication-mode-toggle')), 'enlarged-text switch-mode')
  expectTouchTarget(await measureHitTarget(page.locator('.authentication-recovery-toggle')), 'enlarged-text recovery')
})