import { expect, test, type Page } from '@playwright/test'

interface FitRect { left: number; top: number; right: number; bottom: number; width: number; height: number }
interface AvatarFit { initials: FitRect; avatar: FitRect; name: FitRect }
const insideAvatar = (fit: AvatarFit) =>
  fit.initials.left >= fit.avatar.left - 0.5 && fit.initials.right <= fit.avatar.right + 0.5 &&
  fit.initials.top >= fit.avatar.top - 0.5 && fit.initials.bottom <= fit.avatar.bottom + 0.5
const touchesName = (fit: AvatarFit) =>
  fit.initials.left < fit.name.right && fit.initials.right > fit.name.left &&
  fit.initials.top < fit.name.bottom && fit.initials.bottom > fit.name.top

async function openProfile(page: Page, name = 'owner') {
  await page.getByRole('button', { name: new RegExp(`^Профиль: ${name} ·`) }).click()
  await expect(page.getByRole('dialog', { name: 'Профиль участника' })).toBeVisible()
  await expect(page.getByRole('heading', { name, exact: true })).toBeVisible()
}

test.beforeEach(async ({ page }) => {
  await page.setViewportSize({ width: 3440, height: 1235 })
  await page.route('**/members/qa-*', async (route) => {
    const name = route.request().url().split('/qa-')[1]
    await route.fulfill({ json: { user_id: `qa-${name}`, login: name, display_name: name, role: 'MEMBER', presence: 'online' } })
  })
  await page.goto('/tests/member_popover/fixture.html')
})

test('avatar initials stay wholly inside the avatar circle at 200% root text and unchanged at normal size', async ({ page }, testInfo) => {
  // Live text ranges of the rendered initials against the painted avatar circle and the display name.
  const measureFits = () => page.evaluate((): { popover: AvatarFit; owner: AvatarFit; member: AvatarFit } => {
    const box = (el: { getBoundingClientRect(): DOMRect }): FitRect => {
      const { left, top, right, bottom, width, height } = el.getBoundingClientRect()
      return { left, top, right, bottom, width, height }
    }
    const initials = (el: Element): FitRect => {
      const range = document.createRange()
      range.selectNodeContents(el)
      return box(range)
    }
    const rosterAvatar = (prefix: string) => {
      const row = Array.from(document.querySelectorAll('.members-voice-roster button.member-card'))
        .find((candidate) => candidate.getAttribute('aria-label')?.startsWith(`Профиль: ${prefix} ·`))!
      return { avatar: row.querySelector('.member-avatar')!, name: row.querySelector('.member-name')! }
    }
    const popover = document.querySelector('[data-testid="member-popover"]')!
    const popoverAvatar = popover.querySelector('.member-popover-avatar')!
    const owner = rosterAvatar('owner')
    const member = rosterAvatar('member')
    return {
      popover: { initials: initials(popoverAvatar), avatar: box(popoverAvatar), name: box(popover.querySelector('.member-popover-identity h2')!) },
      owner: { initials: initials(owner.avatar), avatar: box(owner.avatar), name: box(owner.name) },
      member: { initials: initials(member.avatar), avatar: box(member.avatar), name: box(member.name) },
    }
  })
  for (const [width, height] of [[1008, 800], [1440, 900], [390, 844]] as const) {
    await page.setViewportSize({ width, height })
    await page.goto('/tests/member_popover/fixture.html?scale=200')
    await openProfile(page)
    const fits = await measureFits()
    for (const [surface, fit] of Object.entries(fits)) {
      expect(insideAvatar(fit), `initials wholly inside the ${surface} avatar at ${width}px with root text 200%`).toBe(true)
      expect(touchesName(fit), `initials clear of the ${surface} display name at ${width}px with root text 200%`).toBe(false)
    }
    await page.screenshot({ path: testInfo.outputPath(`avatar-fit-root200-${width}.png`) })
  }
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.goto('/tests/member_popover/fixture.html')
  await openProfile(page)
  const normal = await measureFits()
  expect(normal.popover.avatar.width).toBe(44)
  expect(normal.popover.avatar.height).toBe(44)
  expect(normal.owner.avatar.width).toBe(32)
  expect(normal.owner.avatar.height).toBe(32)
  for (const [surface, fit] of Object.entries(normal)) {
    expect(insideAvatar(fit), `initials wholly inside the ${surface} avatar at normal size`).toBe(true)
    expect(touchesName(fit), `initials clear of the ${surface} display name at normal size`).toBe(false)
  }
  await page.screenshot({ path: testInfo.outputPath('avatar-fit-normal-1440.png') })
})