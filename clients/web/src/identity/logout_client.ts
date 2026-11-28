import { tracedFetch } from '../telemetry/client_tracing'
import { apiBaseUrl } from '../config/runtime'
import { sessionCookieOperation } from './session_cookie/operation'
import { sessionCookieChanged } from './session_cookie/sync'

export type LogoutRequest = (input: string, init: RequestInit) => Promise<Response>

export async function logout(request: LogoutRequest = tracedFetch, accountId?: string): Promise<void> {
 return sessionCookieOperation(async signal => {
  let response: Response
  try {
    response = await request(`${apiBaseUrl}/auth/logout`, {
      method: 'POST', credentials: 'same-origin', signal,
      headers: { accept: 'application/json', ...(accountId ? { 'X-Account-ID': accountId } : {}) },
    })
  } catch {
    throw new Error('Нет связи с сервером. Выход не подтверждён; повторите попытку.')
  }
  if (response.status === 409) throw new Error('Аккаунт изменился. Обновите страницу перед выходом.')
  if (response.status !== 204) throw new Error(`Сервер не завершил сессию (${response.status}). Повторите попытку.`)
  sessionCookieChanged()
 })
}
