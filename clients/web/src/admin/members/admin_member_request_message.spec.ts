import { describe, expect, it } from 'vitest'
import { AdminDirectoryError } from '../../identity/admin_directory_client'
import { adminRequestMessage } from './admin_member_request_message'

// The members leaf error mapping moved out of the owner file for the save packet's line budget;
// the exact strings the directory and the shared feedback produce stay pinned here.

describe('admin member request message', () => {
  it('maps 401 and 403 directory errors to the session and access messages', () => {
    expect(adminRequestMessage(new AdminDirectoryError('любое сообщение', 401), 'fallback')).toBe('Сессия завершена. Войдите снова.')
    expect(adminRequestMessage(new AdminDirectoryError('любое сообщение', 403), 'fallback')).toBe('Нет доступа к этому действию.')
  })

  it('maps bounded transport-status fallbacks through the shared feedback', () => {
    expect(adminRequestMessage(new AdminDirectoryError('Не удалось выполнить запрос (503).', 503), 'fallback')).toBe('Сервис временно не отвечает. Попробуйте позже.')
    expect(adminRequestMessage(new AdminDirectoryError('Не удалось выполнить запрос (404).', 404), 'fallback')).toBe('Запрошенный ресурс не найден.')
  })

  it('maps network TypeErrors, plain errors and unknown causes', () => {
    expect(adminRequestMessage(new TypeError('fetch failed'), 'fallback')).toBe('Нет соединения с сервером. Проверьте подключение.')
    expect(adminRequestMessage(new Error('Своя ошибка'), 'fallback')).toBe('Своя ошибка')
    expect(adminRequestMessage('строка', 'fallback')).toBe('fallback')
  })
})