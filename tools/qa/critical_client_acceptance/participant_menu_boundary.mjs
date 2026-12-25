// The controlled voice-kick request boundary contract for the native participant-menu acceptance
// leaf (issue #963 U09 B): one pure identity helper, covered natively by
// participant_menu_boundary.test.mjs. The leaf routes the real endpoint, so every captured request
// is classified here — the exact-target and no-duplicate assertions never guess a URL shape.
export function kickRequestTarget(method, url) {
  if (method !== 'POST') return null
  let pathname
  try { pathname = new URL(url).pathname } catch { return null }
  const match = /^\/api\/v1\/admin\/accounts\/([^/]+)\/voice-kick\/?$/.exec(pathname)
  return match === null ? null : decodeURIComponent(match[1])
}