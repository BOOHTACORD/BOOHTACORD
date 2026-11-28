import { expect, test } from '@playwright/test'
import { installDMSearchRoutes } from './routes'
import { mountDMSearch } from './mount'

test('direct-message search scrolls to and highlights a result in the conversation', async ({ page }, testInfo) => {
  const historyQueries: string[] = []
  page.on('request', (request) => {
    const url = new URL(request.url())
    if (url.pathname.endsWith('/direct-messages/dm-1/messages')) historyQueries.push(url.search)
  })
  await installDMSearchRoutes(page)
  await mountDMSearch(page)

  await expect(page.getByRole('button', { name: 'Найти сообщение', exact: true })).toHaveCount(0)
  await expect(page.getByRole('menuitem', { name: 'Найти сообщение', exact: true })).toHaveCount(0)
  await page.getByRole('button', { name: 'Открыть результат из основного поиска' }).click()
  const target = page.locator('[data-message-id="message-1"].message-search-target')
  await expect(target).toBeVisible()
  await expect(target).toContainText('Оригинальный контекст')
  await expect(page.getByRole('heading', { name: 'Контекст найденного сообщения' })).toHaveCount(0)
  await expect.poll(() => target.evaluate((row) => {
    const viewport = row.closest('.message-list')!
    const bounds = row.getBoundingClientRect(), view = viewport.getBoundingClientRect()
    return bounds.top >= view.top && bounds.bottom <= view.bottom
  })).toBe(true)
  await expect(page.getByRole('searchbox', { name: 'Запрос' })).toHaveCount(0)
  const list = page.locator('.direct-message-conversation .message-list')
  await list.evaluate((viewport) => { viewport.scrollTop = viewport.scrollHeight / 2; viewport.dispatchEvent(new Event('scroll')) })
  await page.evaluate(() => new Promise<void>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))))
  const beforeAnchor = await page.locator('.direct-message-conversation .message-list').evaluate((viewport) => {
    const top = viewport.getBoundingClientRect().top
    const row = [...viewport.querySelectorAll<HTMLElement>('[data-message-id]')].find((item) => item.getBoundingClientRect().bottom > top)!
    return { id: row.dataset.messageId!, offset: row.getBoundingClientRect().top - top }
  })
  const savedPosition = await page.evaluate(async () => {
    const { loadPosition } = await import('/src/conversation/context_position/memory.ts')
    return loadPosition(JSON.stringify(['self', 'DIRECT_MESSAGE', 'dm-1']))
  })
  expect(savedPosition).not.toBeNull()
  expect(beforeAnchor.id).toBe(savedPosition!.id)
  await page.screenshot({ path: testInfo.outputPath('search-result-in-conversation.png') })
  await page.getByRole('button', { name: 'Переключить диалог' }).click()
  await expect(page.getByRole('heading', { name: 'Борис' })).toBeVisible()
  await expect(page.getByText('Сообщений пока нет.', { exact: true })).toBeVisible()
  await page.getByRole('button', { name: 'Переключить диалог' }).click()
  await expect(page.getByRole('heading', { name: 'Алиса' })).toBeVisible()
  await expect(page.getByRole('heading', { name: 'Сохранённая позиция', exact: true })).toHaveCount(0)
  expect(await page.evaluate(async () => {
    const { loadPosition } = await import('/src/conversation/context_position/memory.ts')
    return loadPosition(JSON.stringify(['self', 'DIRECT_MESSAGE', 'dm-1']))
  })).not.toBeNull()
  await expect.poll(() => historyQueries.filter((query) => query.includes('at=')).length).toBe(2)
  const restoredAnchorId = new URLSearchParams(historyQueries.filter((query) => query.includes('at=')).at(-1)).get('at')!
  expect(restoredAnchorId).toBe(beforeAnchor.id)
  const restoredAnchor = async () => page.locator('.direct-message-conversation .message-list').evaluate((viewport) => {
    const top = viewport.getBoundingClientRect().top
    const row = [...viewport.querySelectorAll<HTMLElement>('[data-message-id]')].find((item) => item.getBoundingClientRect().bottom > top)!
    return { id: row.dataset.messageId!, offset: row.getBoundingClientRect().top - top }
  })
  await expect.poll(async () => {
    const current = await restoredAnchor()
    return current.id === beforeAnchor.id && Math.abs(current.offset - beforeAnchor.offset) <= 2
  }).toBe(true)
  await expect(page.locator(`[data-message-id="${restoredAnchorId}"]`)).toBeVisible()
  const afterAnchor = await restoredAnchor()
  expect(afterAnchor.id).toBe(beforeAnchor.id)
  expect(Math.abs(afterAnchor.offset - beforeAnchor.offset)).toBeLessThanOrEqual(2)
  await page.getByRole('textbox', { name: 'Сообщение' }).fill('Новое сообщение')
  await page.getByRole('button', { name: 'Отправить сообщение' }).click()
  const sentMessage = page.locator('[data-message-id="message-sent"]')
  await expect(sentMessage).toContainText('Новое сообщение')
  await expect.poll(() => sentMessage.evaluate((row) => {
    const viewport = row.closest('.message-list')!
    const bounds = row.getBoundingClientRect(), view = viewport.getBoundingClientRect()
    return bounds.bottom > view.top && bounds.top < view.bottom
  })).toBe(true)
})
