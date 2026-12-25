// #962 runtime mutation diagnostic (QA harness only, covered by mutation_diagnostic.test.mjs):
// categorises the API mutations the no-mutation gate counts, so a failed gate is attributable from
// runtime evidence instead of conjecture. Records only the HTTP method and an allowlisted endpoint
// family — never URLs, queries, bodies, resource IDs, credentials, usernames or headers. The strict
// gate predicate stays the authority; the sole separation below is the validated connection-only
// screen telemetry, counted apart from mutations and fail-closed on any doubt about the shape.

const MUTATION_METHODS = new Set(['POST', 'PUT', 'PATCH', 'DELETE'])

// Explicit allowlisted endpoint families, first match wins. Shapes use [^/]+ segments so resource
// IDs never enter a family; product entries are deliberate voice actions, background entries are
// lease/heartbeat/telemetry machinery. Anything unlisted classifies as 'unclassified'.
const FAMILY_RULES = [
  ['product', 'voice-kick', /^\/api\/v1\/admin\/accounts\/[^/]+\/voice-kick$/],
  ['product', 'voice-timeout', /^\/api\/v1\/admin\/accounts\/[^/]+\/voice-timeout$/],
  ['product', 'voice-deafen', /^\/api\/v1\/voice\/leases\/[^/]+\/deafen\/v\d+$/],
  ['product', 'voice-sound-preferences', /^\/api\/v1\/me\/voice-sound-preferences$/],
  ['product', 'read-cursor', /^\/api\/v1\/(channels|direct-messages)\/[^/]+\/read-cursor$/],
  ['background', 'voice-lease', /^\/api\/v1\/voice\/(channels\/[^/]+\/leases|leases\/[^/]+(\/credential)?)$/],
  ['background', 'telemetry-traces', /^\/api\/v1\/telemetry\/traces$/],
  ['background', 'screen-metrics', /^\/api\/v1\/voice\/screen-metrics$/],
  ['background', 'screen-telemetry', /^\/api\/v1\/voice\/leases\/[^/]+\/screen-telemetry$/],
  ['background', 'screen-viewer-heartbeat', /^\/api\/v1\/voice\/leases\/[^/]+\/screen-viewers(\/[^/]+)?$/],
  ['background', 'screen-previews', /^\/api\/v1\/voice\/(leases\/[^/]+\/)?screen-previews(\/|$)/],
  ['background', 'screen-profile', /^\/api\/v1\/voice\/leases\/[^/]+\/screen-profile(\/|$)/],
]

// Categorical view of one mutation request: method plus allowlisted family, nothing else. Returns
// null for non-mutation methods or unparseable URLs.
export function describeMutation(method, url) {
  if (!MUTATION_METHODS.has(method)) return null
  let pathname
  try { pathname = new URL(url).pathname } catch { return null }
  for (const [kind, family, shape] of FAMILY_RULES) {
    if (shape.test(pathname)) return { method, family: `${kind}:${family}` }
  }
  return { method, family: 'unclassified' }
}

// #962 the real 393-width run attributed its unexpected background POSTs to the voice connection
// poller (connection_state/stats.ts -> report_media/connection.ts, ~5s cadence) posting to the same
// screen-metrics endpoint. Separation is narrow and fail-closed: only an exact POST to this exact
// path whose body matches the connection reporter shape is telemetry. Unreadable or malformed
// bodies, sender/receiver reports, other methods, unexpected fields and other paths stay mutations.
// The body is read in-memory only (postDataJSON), validated and dropped — never logged or retained.
const SCREEN_METRICS_PATH = '/api/v1/voice/screen-metrics'
const CONNECTION_KEYS = ['platform', 'direction', 'state', 'connection_quality', 'sample_age_ms']
const OPTIONAL_CONNECTION_KEYS = new Set(['rtt_ms'])
const WEB_PLATFORMS = new Set(['desktop_web', 'ios_web', 'android_web'])
const CONNECTION_QUALITIES = new Set(['EXCELLENT', 'GOOD', 'POOR', 'LOST', 'UNKNOWN'])

export function isConnectionScreenMetrics(method, url, request) {
  if (method !== 'POST') return false
  let pathname
  try { pathname = new URL(url).pathname } catch { return false }
  if (pathname !== SCREEN_METRICS_PATH) return false
  let body
  try { body = request.postDataJSON() } catch { return false }
  if (typeof body !== 'object' || body === null || Array.isArray(body)) return false
  const keys = Object.keys(body)
  if (!keys.every(key => CONNECTION_KEYS.includes(key) || OPTIONAL_CONNECTION_KEYS.has(key))) return false
  if (!CONNECTION_KEYS.every(key => Object.prototype.hasOwnProperty.call(body, key))) return false
  if (!WEB_PLATFORMS.has(body.platform) || body.direction !== 'connection' || body.state !== 'playing') return false
  if (!CONNECTION_QUALITIES.has(body.connection_quality) || body.sample_age_ms !== 0) return false
  return body.rtt_ms === undefined || (typeof body.rtt_ms === 'number' && Number.isFinite(body.rtt_ms) && body.rtt_ms >= 0)
}

// Wraps the harness request listeners: counts exactly what the given gate predicate counts and
// keeps a categorical event trail per page. The trail is append-only and one entry per counted
// mutation, so a count taken before a flow doubles as the trail mark for summary() afterwards.
// Validated connection-only telemetry is counted apart (telemetryOf) and never enters the trail.
export function createMutationTracker(pages, isMutation) {
  const trails = new Map(pages.map(page => [page, []]))
  const telemetry = new Map(pages.map(page => [page, 0]))
  for (const [page, trail] of trails) page.on('request', request => {
    const method = request.method(), url = request.url()
    if (!isMutation(method, url)) return
    if (isConnectionScreenMetrics(method, url, request)) {
      telemetry.set(page, telemetry.get(page) + 1)
      return
    }
    const event = describeMutation(method, url)
    if (event) trail.push(event)
  })
  return {
    countOf: page => trails.get(page).length,
    telemetryOf: page => telemetry.get(page),
    summary: (page, from) => {
      const counts = new Map()
      for (const { method, family } of trails.get(page).slice(from)) {
        const key = `${method} ${family}`
        counts.set(key, (counts.get(key) ?? 0) + 1)
      }
      return Object.fromEntries(counts)
    },
  }
}