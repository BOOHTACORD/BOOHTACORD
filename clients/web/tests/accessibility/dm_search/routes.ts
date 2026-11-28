import type { Page } from '@playwright/test'

export async function installDMSearchRoutes(page: Page) {
  await page.route('**/api/v1/**', route => {
    const url = new URL(route.request().url())
    const message = {
      id: 'message-1', direct_message_id: 'dm-1', author_id: 'member-1',
      client_message_id: 'client-message-1', body: 'Оригинальный контекст',
      created_at: '2026-10-09T12:00:00Z', revision: 1, deleted: false,
      attachments: [], mention_user_ids: [],
    }
    if (url.pathname === '/api/v1/auth/session') {
      return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ authenticated: true, account_id: 'self', role: 'MEMBER' }) })
    }
    if (url.pathname.endsWith('/search')) {
      return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ messages: [{
        id: message.id, direct_message_id: 'dm-1', author_id: 'member-1',
        body: 'Найденный результат', created_at: message.created_at, revision: 1,
      }] }) })
    }
    if (url.pathname.endsWith('/messages')) {
      if (route.request().method() === 'POST') {
        const sent = route.request().postDataJSON()
        return route.fulfill({ status: 201, contentType: 'application/json', body: JSON.stringify({ ...message, id: 'message-sent', author_id: 'self', client_message_id: sent.client_message_id, body: sent.body, created_at: '2026-10-09T13:00:00Z' }) })
      }
      if (url.searchParams.has('after')) {
        const newer = Array.from({ length: 20 }, (_, index) => ({ ...message,
          id: `newer-${index + 1}`, client_message_id: `client-newer-${index + 1}`,
          body: `Новое рядом ${index + 1}`,
          created_at: new Date(Date.parse(message.created_at) + (index + 1) * 60_000).toISOString(),
        }))
        return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ messages: newer }) })
      }
      const older = Array.from({ length: 19 }, (_, index) => ({ ...message,
        id: `older-${index + 1}`, client_message_id: `client-older-${index + 1}`,
        body: `Старое сообщение ${index + 1}`,
        created_at: new Date(Date.parse(message.created_at) - (index + 1) * 60_000).toISOString(),
      }))
      const aroundId = url.searchParams.get('at')
      const around = aroundId ? [...older, message].find((item) => item.id === aroundId) ?? { ...message, id: aroundId, client_message_id: `client-${aroundId}` } : null
      const page = around ? [around, ...older.filter((item) => item.id !== around.id)] : []
      return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ messages: page, ...(around ? { next_cursor: 'older-19' } : {}) }) })
    }
    if (url.pathname === '/api/v1/members') {
      return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ members: [{
        user_id: 'member-1', login: 'alice', display_name: 'Алиса', role: 'MEMBER',
      }] }) })
    }
    return route.fulfill({ status: 200, contentType: 'application/json', body: '{}' })
  })
}
