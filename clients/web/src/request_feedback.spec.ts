import { describe, expect, it } from 'vitest'

import { commandFailureFeedback, requestFailureFeedback, requestFailureMessage } from './request_feedback'

describe('request failure presentation', () => {
  it('localizes offline and timeout failures', () => {
    expect(requestFailureMessage(new TypeError('Failed to fetch'), 'fallback')).toBe('Нет соединения с сервером. Проверьте подключение.')
    expect(requestFailureMessage(new Error('offline'), 'fallback')).toBe('Нет соединения с сервером. Проверьте подключение.')
    expect(requestFailureMessage(Object.assign(new Error('request'), { name: 'TimeoutError' }), 'fallback')).toBe('Сервер не ответил вовремя. Повторите попытку.')
  })

  it('preserves a meaningful server message and uses fallback for cancellation', () => {
    expect(requestFailureMessage(new Error('Недостаточно прав.'), 'fallback')).toBe('Недостаточно прав.')
    expect(requestFailureMessage(Object.assign(new Error('cancelled'), { name: 'AbortError' }), 'fallback')).toBe('fallback')
  })

  it('does not offer a blind retry after access denial and keeps transient errors retryable', () => {
    expect(requestFailureFeedback(Object.assign(new Error('403'), { status: 403 }), 'fallback')).toEqual({ message: 'Нет доступа к этому действию.', retryable: false })
    expect(requestFailureFeedback(Object.assign(new Error('503'), { status: 503 }), 'fallback').retryable).toBe(true)
    expect(requestFailureFeedback(new TypeError('Failed to fetch'), 'fallback').retryable).toBe(true)
  })
})

describe('command failure presentation', () => {
  const rejection = (status: number) => Object.assign(new Error('Сервер отклонил запрос.'), { status })

  it('keeps direct deliberate retries for 429/503, demands a state check for 409 and retires denial, session and gone-target commands', () => {
    expect(commandFailureFeedback(rejection(403), 'fallback')).toEqual({ message: 'Нет доступа к этому действию.', kind: 'rejected', retryable: false, blocked: true, requiresRecheck: false })
    expect(commandFailureFeedback(rejection(401), 'fallback')).toEqual({ message: 'Сессия завершена. Войдите снова.', kind: 'rejected', retryable: false, blocked: true, requiresRecheck: false })
    expect(commandFailureFeedback(rejection(404), 'fallback')).toEqual({ message: 'Запрошенный ресурс не найден.', kind: 'rejected', retryable: false, blocked: true, requiresRecheck: false })
    expect(commandFailureFeedback(rejection(409), 'fallback')).toEqual({ message: 'Данные изменились. Обновите их перед повтором.', kind: 'rejected', retryable: true, blocked: false, requiresRecheck: true })
    expect(commandFailureFeedback(rejection(429), 'fallback')).toEqual({ message: 'Слишком много запросов. Подождите немного и повторите попытку.', kind: 'rejected', retryable: true, blocked: false, requiresRecheck: false })
    // 507 stays a definite rejection: the contracts reserve it for attachment-storage reservation failures (openapi.yaml), not lost commands.
    expect(commandFailureFeedback(rejection(503), 'fallback')).toEqual({ message: 'Сервис временно не отвечает. Попробуйте позже.', kind: 'rejected', retryable: true, blocked: false, requiresRecheck: false })
    expect(commandFailureFeedback(rejection(507), 'fallback').kind).toBe('rejected')
  })

  it('marks lost responses and server-side failures as unconfirmed outcomes that require a state check', () => {
    const message = 'Не удалось подтвердить результат действия. Проверьте текущее состояние перед повтором.'
    const causes = [new TypeError('Failed to fetch'), Object.assign(new Error('timeout'), { name: 'TimeoutError' }), rejection(500), rejection(408)]
    for (const cause of causes) expect(commandFailureFeedback(cause, 'fallback')).toEqual({ message, kind: 'uncertain', retryable: false, blocked: false, requiresRecheck: true })
  })
})
