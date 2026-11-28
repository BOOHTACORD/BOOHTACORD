let channel: BroadcastChannel | undefined
let listeners = 0
function connection(): BroadcastChannel | undefined {
  if (typeof window === 'undefined' || typeof window.BroadcastChannel !== 'function') return
  try { return channel ??= new window.BroadcastChannel('boohtacord:session-cookie:v1') }
  catch { return undefined }
}

export function sessionCookieChanged(): void { connection()?.postMessage('changed') }

export function observeSessionCookieChanges(refresh: () => void): () => void {
  const current = connection()
  if (!current) return () => {}
  listeners++
  const receive = (event: MessageEvent<unknown>) => { if (event.data === 'changed') refresh() }
  current.addEventListener('message', receive)
  let stopped = false
  return () => {
    if (stopped) return
    stopped = true
    current.removeEventListener('message', receive)
    if (--listeners === 0) { current.close(); if (channel === current) channel = undefined }
  }
}
