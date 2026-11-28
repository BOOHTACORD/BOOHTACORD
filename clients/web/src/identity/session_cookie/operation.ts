// Cookie-writing responses must settle before another tab changes the session.
// Ordinary protected responses never rewrite cookies; login/restore/logout and
// explicit revocations share this origin-wide lock. No tokens enter storage.
const lockName = 'boohtacord:session-cookie:v1'
let localQueue: Promise<unknown> = Promise.resolve()

export async function sessionCookieOperation<T>(operation: (signal: AbortSignal) => Promise<T>, owner?: AbortSignal): Promise<T> {
  const controller = new AbortController()
  const cancel = () => controller.abort(owner?.reason)
  if (owner?.aborted) cancel()
  else owner?.addEventListener('abort', cancel, { once: true })
  const timeout = setTimeout(() => controller.abort(new DOMException('Сервер не ответил вовремя. Повторите попытку.', 'TimeoutError')), 20000)
  let aborted!: () => void
  const failure = new Promise<never>((_resolve, reject) => {
    aborted = () => reject(controller.signal.reason)
    controller.signal.addEventListener('abort', aborted, { once: true })
    if (controller.signal.aborted) aborted()
  })
  const run = () => { controller.signal.throwIfAborted(); return operation(controller.signal) }
  const locks = typeof navigator !== 'undefined' ? navigator.locks : undefined
  const scheduled = locks
    ? locks.request(lockName, { mode: 'exclusive', signal: controller.signal }, run)
    : localQueue.then(run, run)
  // SSR/older browsers retain document-local ordering; current secure browsers
  // use Web Locks for independent tabs. Rejection must not poison the queue.
  if (!locks) localQueue = scheduled.catch(() => undefined)
  try { return await Promise.race([scheduled, failure]) }
  finally {
    clearTimeout(timeout)
    owner?.removeEventListener('abort', cancel)
    controller.signal.removeEventListener('abort', aborted)
  }
}
