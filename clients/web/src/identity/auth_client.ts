import { tracedFetch } from '../telemetry/client_tracing'
import { apiBaseUrl } from '../config/runtime'
import { validCodePointLength } from '../validation/unicode_limits/unicode_limits'
import { capacityFromHeaders, rateLimitError } from './authentication_flow/retry_after'
import { sessionCookieOperation } from './session_cookie/operation'
import { sessionCookieChanged } from './session_cookie/sync'

export interface AuthenticationInput {
  login: string
  password: string
}

export type AuthenticationRequest = (input: string, init: RequestInit) => Promise<Response>

export class AuthenticationFieldError extends Error {
  constructor(readonly field: keyof AuthenticationInput, message: string) { super(message) }
}

const knownCodes = new Set([
  'VALIDATION_FAILED', 'CONFLICT', 'UNAUTHENTICATED', 'AUTH_BUSY', 'AUTH_UNAVAILABLE',
  'REGISTRATION_NOT_READY', 'MAINTENANCE', 'MAINTENANCE_UNAVAILABLE', 'RATE_LIMITED',
  'INTERNAL', 'ORIGIN_REJECTED', 'FORBIDDEN',
])

async function responseError(path: string, response: Response): Promise<Error> {
  const { status } = response
  const body: unknown = await response.json().catch(() => null)
  const detail = body && typeof body === 'object' && 'error' in body ? body.error : null
  const record = detail && typeof detail === 'object' ? detail as Record<string, unknown> : {}
  const code = typeof record.code === 'string' && knownCodes.has(record.code) ? record.code : null
  function classify() {
    if (status === 401 && path === '/auth/login') {
      return new Error('Не удалось войти. Проверьте логин и пароль.')
    }
    if (status === 409 && path === '/auth/register') {
      return new AuthenticationFieldError('login', 'Этот логин уже занят. Выберите другой.')
    }
    if (status === 429) return rateLimitError(response)
    if (status === 503 && (code === 'AUTH_BUSY' || response.headers.has('retry-after'))) {
      return capacityFromHeaders(response)
    }
    if (status === 503 && code === 'AUTH_UNAVAILABLE') {
      return new Error('Вход недоступен. Повторите вручную позже.')
    }
    if (typeof record.message === 'string' && record.message.length > 0 && record.message.length <= 256) {
      return new Error(record.message)
    }
    return new Error('Не удалось выполнить запрос. Повторите вручную позже.')
  }
  return Object.assign(classify(), { status, code })
}

async function send(path: string, input: AuthenticationInput, request: AuthenticationRequest): Promise<void> {
 return sessionCookieOperation(async signal => {
  const response = await request(`${apiBaseUrl}${path}`, {
    method: 'POST',
    credentials: 'same-origin',
    headers: { accept: 'application/json', 'content-type': 'application/json' },
    body: JSON.stringify(input),
    signal,
  }).catch(() => { throw new Error('Нет соединения с сервером. Проверьте сеть и повторите вручную.') })
  if (!response.ok) throw await responseError(path, response)
  if (path === '/auth/login') sessionCookieChanged()
 })
}

export function login(input: AuthenticationInput, request: AuthenticationRequest = tracedFetch): Promise<void> {
  return send('/auth/login', input, request)
}

export function register(input: AuthenticationInput, request: AuthenticationRequest = tracedFetch): Promise<void> {
  if (!validCodePointLength(input.password, 12, 128)) return Promise.reject(new AuthenticationFieldError('password', 'Пароль должен содержать от 12 до 128 символов.'))
  return send('/auth/register', input, request)
}
