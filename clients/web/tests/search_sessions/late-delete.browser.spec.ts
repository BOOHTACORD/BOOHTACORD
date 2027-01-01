import { expect, test } from '@playwright/test'

for (const kind of ['CHANNEL', 'DIRECT_MESSAGE']) {
  for (const direction of ['before', 'after']) {
    test(`${kind} redacts an unseen row on the first render of a delayed ${direction} page`, async ({ page }, info) => {
      let release!: () => void
      const blocked = new Promise<void>(resolve => { release = resolve })
      await page.route('**/api/v1/members/**', route => route.fulfill({ status: 404, json: {} }))
      await page.route('**/api/v1/**/own/messages?**', async route => {
        const delayed = new URL(route.request().url()).searchParams.has(direction)
        if (delayed) await blocked
        return route.fulfill({ json: { messages: [{
          id: delayed ? 'late' : 'target', channel_id: 'own', direct_message_id: 'own', author_id: 'author',
          client_message_id: 'synthetic', body: delayed ? 'synthetic-hidden' : 'synthetic-anchor',
          created_at: '2026-10-28T19:00:00Z', revision: 1, deleted: false, mention_user_ids: ['member'],
          attachments: delayed ? [{ id: 'attachment', original_name: 'hidden.txt', byte_size: 10 }] : [],
        }], next_cursor: delayed ? undefined : 'cursor' } })
      })
      await page.goto(`/tests/search_sessions/live-context.html?kind=${kind}`)
      await expect(page.locator('[data-search-anchor]')).toContainText('synthetic-anchor')
      const pending = page.waitForRequest(request => new URL(request.url()).searchParams.has(direction))
      await page.getByRole('button', { name: direction === 'before' ? /предыдущие/ : /следующие/ }).click()
      await pending
      await page.evaluate(async kind => {
        const target = document.querySelector('.search-context-list')!
        new MutationObserver(() => {
          if (/synthetic-hidden|hidden\.txt/.test(target.textContent ?? '')) target.setAttribute('data-leak', 'yes')
        }).observe(target, { childList: true, subtree: true, characterData: true })
        await (window as any).contextHints.apply({
          kind: kind === 'CHANNEL' ? 'message.deleted' : 'direct_message.message_deleted',
          payload: { channel_id: 'own', direct_message_id: 'own', message_id: 'late' },
        })
      }, kind)
      release()
      const row = page.locator('[data-message-id="late"]')
      await expect(row).toBeVisible()
      await expect(page.locator('[data-leak]')).toHaveCount(0, { timeout: 500 })
      await expect(row).toContainText('Сообщение удалено.')
      await expect(row.getByRole('link')).toHaveCount(0)
      await page.screenshot({ path: info.outputPath(`deleted-${kind}-${direction}.png`) })
    })
  }
}
