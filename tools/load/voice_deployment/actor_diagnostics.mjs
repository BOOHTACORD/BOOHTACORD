import { parseRetryAfter } from './login_budget.mjs'

// Voice deployment bounded actor diagnostics: promise-free per-actor observation of the
// isolated localhost join path. Only bounded enums, booleans, counts and safe numeric
// statuses are retained -- never URLs, UUIDs, logins, bodies, headers, SDP or raw errors.
const ORIGIN = 'https://localhost:4810'
const UUID = '[0-9a-fA-F]{8}(?:-[0-9a-fA-F]{4}){3}-[0-9a-fA-F]{12}'
const FAILURE_TAGS = ['ERR_NETWORK_CHANGED', 'ERR_CONNECTION_RESET', 'ERR_CONNECTION_REFUSED',
                      'ERR_ABORTED', 'ERR_TIMED_OUT', 'ERR_CONNECTION_CLOSED',
                      'ERR_NAME_NOT_RESOLVED', 'ERR_INTERNET_DISCONNECTED']
const RTC_STATES = ['new', 'connecting', 'connected', 'disconnected', 'failed', 'closed']
const ROUTES = [
  ['authLogin', 'POST', new RegExp('^/api/v1/auth/login$')],
  ['authSession', 'GET', new RegExp('^/api/v1/auth/session$')],
  ['voiceLease', 'POST', new RegExp(`^/api/v1/voice/channels/(?:${UUID})/leases(?:/v1)?$`)],
  ['voiceCredential', 'POST', new RegExp(`^/api/v1/voice/leases/(?:${UUID})/credential(?:/v1)?$`)],
]
const STAGES = ROUTES.map(([stage]) => stage)

function classifyError(error) {
  if (error === undefined || error === null) return null
  const name = String(error.name ?? '')
  const message = String(error.message ?? '')
  if (name === 'TimeoutError' || /timeout/i.test(message)) return 'timeout'
  if (/closed/i.test(message)) return 'target_closed'
  return 'other'
}

export function watchActor(page) {
  const lastStatus = {}
  let loginRetryAfter = null
  const failureTags = Object.fromEntries(FAILURE_TAGS.map(tag => [tag, 0]))
  const onResponse = response => {
    let url
    try { url = new URL(response.url()) } catch { return }
    if (url.origin !== ORIGIN) return
    const method = response.request().method()
    const route = ROUTES.find(([, want, pattern]) => want === method && pattern.test(url.pathname))
    if (route === undefined) return
    const status = response.status()
    if (Number.isInteger(status) && status >= 100 && status <= 599) lastStatus[route[0]] = status
    if (route[0] === 'authLogin') {
      loginRetryAfter = status === 429 ? parseRetryAfter(response.headers()['retry-after']) : null
    }
  }
  const onFailed = request => {
    let url
    try { url = new URL(request.url()) } catch { return }
    if (url.origin !== ORIGIN) return
    const tracked = ROUTES.some(([, method, path]) => method === request.method() && path.test(url.pathname))
    if (!tracked && url.pathname !== '/' && url.pathname !== '/api/v1/health') return
    const code = String(request.failure()?.errorText ?? '').replace(/^net::/, '')
    if (Object.hasOwn(failureTags, code)) failureTags[code] += 1
  }
  page.on('response', onResponse)
  page.on('requestfailed', onFailed)
  async function read(error) {
    const summary = {
      errorType: classifyError(error),
      loginRetryAfter,
      statuses: Object.fromEntries(STAGES.map(stage => [stage, lastStatus[stage] ?? null])),
      failureTags: {...failureTags},
      authForm: null, appShell: null, rtcStates: null, browserClosed: false,
    }
    try {
      const dom = await page.evaluate(states => {
        const counts = Object.fromEntries(states.map(state => [state, 0]))
        for (const peer of window.__qaPeers ?? []) {
          if (Object.hasOwn(counts, peer.connectionState)) counts[peer.connectionState] += 1
        }
        return {
          authForm: Boolean(document.querySelector('input[type="password"]')),
          appShell: Boolean(document.querySelector('[data-testid="app-shell"]')),
          rtcStates: counts,
        }
      }, RTC_STATES)
      summary.authForm = dom.authForm
      summary.appShell = dom.appShell
      summary.rtcStates = dom.rtcStates
    } catch {
      summary.browserClosed = true
    }
    return summary
  }
  function close() {
    page.off('response', onResponse)
    page.off('requestfailed', onFailed)
  }
  return { read, close, retryAfter: () => loginRetryAfter }
}
