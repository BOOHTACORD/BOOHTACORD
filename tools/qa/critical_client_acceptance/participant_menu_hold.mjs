// The controlled held-response lifecycle for the native kick boundary (issue #963 packet 12): one
// owner for the capture/hold/settle/cleanup ordering of the synthetic voice-kick POST. It exists
// because Playwright 1.63 settles a pending route when that route's handler is removed — the
// removal-time fallback continue would deliver the destructive POST to the real server and make
// the handler's late fulfill reject with "Route is already handled!", an unhandled rejection that
// crashes the run and masks the real first assertion. The lifecycle guarantees: every capture
// settles through its guarded transport exactly once and its work promise never rejects; the hold
// gate opens idempotently; and awaiting the settlements lets the caller observe every held
// response before it removes the route. Outcomes stay compact and content-free — phases, settle
// labels and a sanitized loss reason — never URLs, account IDs, tokens or dialog bodies.
const SETTLED = 'settled'
const LOST = 'lost'

function classifyLoss(cause) {
  const message = String((cause && cause.message) || cause)
  if (/already handled/.test(message)) return 'already-handled'
  if (/closed|destroyed|detached/.test(message)) return 'target-closed'
  return 'unknown'
}

export function createHoldLifecycle() {
  let phase = 'reject'
  let open = null
  const held = new Promise(resolve => { open = resolve })
  const invocations = []
  const works = []

  function setPhase(next) { phase = next }

  // One captured request: the phase is snapshotted at capture, the hold gate is awaited when the
  // phase is 'hold', and the guarded transport settles the route exactly once. Any settle failure
  // — a pre-handled route, a late close — is recorded, never thrown, so the route dispatch can
  // never surface an unhandled rejection. The returned work promise always resolves.
  function capture(settle) {
    const current = phase
    const record = { phase: current, settle: null, loss: null }
    invocations.push(record)
    const work = (async () => {
      if (current === 'hold') await held
      try {
        await settle()
        record.settle = SETTLED
      } catch (cause) {
        record.settle = LOST
        record.loss = classifyLoss(cause)
      }
    })()
    works.push(work)
    return work
  }

  // Opens the hold gate; resolving an already-resolved gate is a no-op, so late calls are safe.
  function release() { open() }

  // Observes every captured response. The caller must await this before removing the route: it is
  // what keeps a removal-time fallback continue from pre-settling a held request itself.
  async function awaitSettlements() { await Promise.allSettled(works) }

  function outcome() {
    return {
      captured: invocations.length,
      phases: invocations.map(entry => entry.phase),
      settles: invocations.map(entry => entry.settle),
      losses: invocations.filter(entry => entry.loss !== null).map(entry => entry.loss),
      lost: invocations.filter(entry => entry.settle === LOST).length,
    }
  }

  return { setPhase, capture, release, awaitSettlements, outcome }
}