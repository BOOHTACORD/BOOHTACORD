import { expect, test, type Page } from '@playwright/test'

// The real destructive-confirmation selection contract (issue #952 packet-3e8): on the actual
// AdminPanel channels shell, a same-kind tree switch that outruns the ask (same task, before the
// dialog opens) or lands while the dialog is open must invalidate the confirmation — the stale
// dialog never survives, zero mutations reach the abandoned target, the dead dialog never holds
// the focus — while the next explicit confirmation of the actual current target admits exactly one
// mutation. TEXT and VOICE, before open and while open, mirror the reproduced baseline; every admin
// mutation is fixture-intercepted with 503, so nothing reaches a production store. The VOICE
// failure-state marker is the shared 503 wording since issue #956 U15 B packet 2a (the voice-close
// command consumes commandFailureFeedback); the TEXT archive still carries its own bounded message,
// so each kind pins the marker its owner actually renders — the contract assertions are unchanged.

const KINDS = [
  { kind: 'TEXT' as const, trigger: 'Архивировать канал', marker: '503' },
  { kind: 'VOICE' as const, trigger: 'Закрыть вход', marker: 'Сервис временно не отвечает' },
]

async function mountPanel(page: Page, kind: 'TEXT' | 'VOICE'): Promise<string[]> {
  const requests: string[] = []
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.route('**/api/v1/admin/**', route => {
    const method = route.request().method()
    if (method === 'POST' || method === 'DELETE') requests.push(`${method} ${new URL(route.request().url()).pathname}`)
    return route.fulfill({ status: 503, body: '' })
  })
  await page.goto('/')
  await page.evaluate(async kind => {
    const { createApp, h, createPinia } = await import('/tests/browser_runtime/fixture_dependencies.ts')
    const { default: AdminPanel } = await import('/src/admin/panel/AdminPanel.vue')
    const { default: Header } = await import('/src/shared/workspace_header/SettingsWorkspaceHeader.vue')
    const categories = [{ id: 'qa-category', name: 'QA раздел', position: 0, channels: ['qa-first', 'qa-second'].map((id, position) => ({ id, name: position === 0 ? 'QA Первый' : 'QA Второй', kind, position, description: 'Описание', admissionClosed: false })) }]
    document.body.innerHTML = '<div id="mount"></div>'
    createApp({ render: () => h('main', { class: 'main', style: { height: '100vh' } }, [
      h('div', { class: 'workspace-main-layout' }, [
        h('div', { class: 'workspace-main-panel workspace-main-panel--admin' }, [
          h(Header, { panel: 'admin', navExpanded: false }),
          h(AdminPanel, { accountId: 'qa-admin', categories, revision: 7, section: 'channels' }),
        ]),
      ]),
    ]) }).use(createPinia()).mount('#mount')
  }, kind)
  await page.locator('.admin-topology-tree__channel').filter({ hasText: 'QA Первый' }).click()
  await expect(page.locator('.admin-topology-inspector > header > h3')).toHaveText('QA Первый')
  return requests
}

for (const { kind, trigger, marker } of KINDS) for (const sameTask of [false, true]) {
  test(`the ${kind} destructive confirmation invalidates on a same-kind switch ${sameTask ? 'before the dialog opens' : 'while it is open'}`, async ({ page }) => {
    const requests = await mountPanel(page, kind)
    const danger = page.getByRole('region', { name: 'Опасные действия' })
    const dialog = danger.getByRole('dialog')
    if (sameTask) {
      await page.evaluate(() => {
        const form = document.querySelector('.admin-topology-danger form')!
        const next = [...document.querySelectorAll<HTMLButtonElement>('.admin-topology-tree__channel')].find(el => el.textContent?.includes('QA Второй'))!
        form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }))
        next.click()
      })
    } else {
      await danger.getByRole('button', { name: trigger, exact: true }).click()
      await expect(dialog).toBeVisible()
      await page.locator('.admin-topology-tree__channel').filter({ hasText: 'QA Второй' }).evaluate(el => el.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true })))
    }
    await expect(page.locator('.admin-topology-inspector > header > h3')).toHaveText('QA Второй')
    await expect(dialog, 'the stale confirmation never survives the selection switch').toBeHidden()
    expect(requests, 'the abandoned target never receives a mutation').toHaveLength(0)
    // The invalidated dialog must never hold the focus. The owner cancel restores nothing itself;
    // the browser may still return focus to the control focused before the modal opened (its own
    // dialog-close behavior), which stays a valid control for the current target.
    const held = await page.evaluate(() => {
      const active = document.activeElement
      if (!(active instanceof Element)) return false
      return Boolean(document.querySelector('.admin-confirm-dialog')?.contains(active))
    })
    expect(held, 'the invalidated confirmation never holds the focus in the dead dialog').toBe(false)
    await danger.getByRole('button', { name: trigger, exact: true }).click()
    await expect(dialog).toContainText('QA Второй')
    await dialog.getByRole('button', { name: trigger, exact: true }).click()
    await expect(danger.getByRole('alert')).toContainText(marker)
    expect(requests, 'the fresh confirmation admits exactly one mutation for the current target').toHaveLength(1)
    expect(requests[0]).toContain('qa-second')
  })
}