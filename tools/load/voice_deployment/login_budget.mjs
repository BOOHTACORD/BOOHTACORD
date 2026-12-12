import { setTimeout as delay } from 'node:timers/promises'

export function parseRetryAfter(value) {
  if (typeof value !== 'string' || !/^[1-9][0-9]{0,2}$/.test(value)) return null
  const seconds = Number(value)
  return seconds <= 300 ? seconds : null
}

// Honor the real server budget. An ambiguous timeout never permits another login.
export async function loginWithBudget(login, retryAfter, pause = delay) {
  try {
    await login()
  } catch (error) {
    const seconds = retryAfter()
    if (!Number.isInteger(seconds) || seconds < 1 || seconds > 300) throw error
    await pause(seconds * 1000)
    await login()
  }
}
