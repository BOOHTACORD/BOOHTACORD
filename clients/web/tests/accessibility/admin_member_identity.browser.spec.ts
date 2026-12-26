import { expect, test } from '@playwright/test'

for (const width of [1008, 1440]) {
  test(`full admin identity on keyboard focus at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: width === 1008 ? 720 : 900 })
    const member = {
      account_id: '11111111-1111-4111-8111-111111111111', login: 'login'.repeat(8), display_name: 'Ш'.repeat(80),
      role: 'ADMINISTRATOR', blocked: false, created_at: '2026-10-01T12:00:00Z', updated_at: '2026-10-01T12:00:00Z',
    }
    await page.route('**/api/v1/admin/accounts*', r => r.fulfill({ json: { accounts: [member] } }))
    await page.goto('/')
    await page.evaluate(async () => {
      const { createApp, h } = await import('/node_modules/.vite/deps/vue.js')
      const { default: Members } = await import('/src/admin/members/AdminMembersSection.vue')
      document.body.innerHTML = '<main class="admin-panel admin-panel--members" style="max-width:880px; margin:auto; padding:16px;"><div id="mount"></div></main>'
      createApp({ render: () => h(Members) }).mount('#mount')
      await document.fonts.ready
    })
    const row = page.locator('.admin-table tbody tr')
    const name = row.locator('strong')
    const login = row.locator('small')
    await expect(name).toHaveText(member.display_name)
    await expect(login).toHaveText('@' + member.login)
    const role = row.locator('td').nth(1)
    await expect(role).toHaveText('Администратор')
    for (const field of [name, login]) {
      expect(await field.evaluate(e => e.clientHeight / parseFloat(getComputedStyle(e).lineHeight))).toBeLessThanOrEqual(2)
    }
    const button = row.getByRole('button', { name: /Действия с участником/ })
    await button.click()
    await expect(button).toHaveAttribute('aria-expanded', 'true')
    await button.click()
    await expect(button).toHaveAttribute('aria-expanded', 'false')
    await page.keyboard.press('Shift+Tab')
    await page.keyboard.press('Tab')
    await expect(button).toBeFocused()
    for (const field of [name, login, role]) {
      expect(await field.evaluate(e => e.scrollHeight <= e.clientHeight + 1 && e.scrollWidth <= e.clientWidth + 1)).toBe(true)
    }
    await page.keyboard.press('Enter')
    await row.getByRole('checkbox').check()
    const status = row.locator('.admin-account-status')
    await expect(status).toHaveText('Активен')
    const bottom = await status.evaluate(e => e.getBoundingClientRect().bottom)
    const menu = row.locator('.admin-account-actions-menu')
    expect(bottom).toBeLessThanOrEqual(await menu.evaluate(e => e.getBoundingClientRect().top))
    await expect(row.getByRole('button', { name: /Сбросить пароль/ })).toBeVisible()
  })
}
