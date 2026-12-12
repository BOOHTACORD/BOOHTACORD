import { loadCurrentSession } from '../../identity/current_session'
import { boundedSessionCheck } from '../socket_attempt'
import type { RealtimeConnectOptions } from '../realtime_connection_types'
import { ActionScope } from '../../telemetry/action_scope/scope'

export function createSessionRecovery(check: RealtimeConnectOptions['checkSession'], expired: () => void, schedule: () => void) {
  let pending: ReturnType<typeof boundedSessionCheck> | null = null
  let lease: object | null = null
  function invalidatePending(): void {
    const current = pending
    pending = null
    current?.cancel()
  }
  return {
    cancel(): void { invalidatePending() },
    isSuspended(): boolean { return lease !== null },
    // A confirmed sign-out must not wait for the pending check's cookie-lock hold. The lease is
    // scoped to this controller: a newer suspension replaces it, a stale release stays inert and a
    // current release is one-shot.
    suspend(onRelease: () => void): () => void {
      const current: object = {}
      lease = current
      invalidatePending()
      return () => {
        if (lease !== current) return
        lease = null
        onRelease()
      }
    },
    async check(isCurrent: () => boolean): Promise<void> {
      if (lease) return
      let valid: boolean | null = null
      let failed = false
      const flow = new ActionScope('realtime.session_check')
      flow.step('authorize')
      const current = boundedSessionCheck(check ?? (async signal => (await loadCurrentSession(undefined, signal)) !== null))
      pending = current
      try { valid = await current.result }
      catch { failed = true /* A network failure does not prove session revocation. */ }
      const stillOwned = pending === current
      if (stillOwned) pending = null
      if (!isCurrent()) { flow.finish('superseded', 'generation_changed'); return }
      // An explicitly invalidated check finishes as cancelled and stops before every side effect;
      // only the still-owned pending check may expire the session or schedule a retry.
      if (!stillOwned) { flow.cancel(); return }
      if (valid === false) { flow.finish('rejected', 'auth_revoked'); expired(); return }
      if (valid === null) flow.finish(failed ? 'failed' : 'timeout', 'session_check_inconclusive')
      else flow.finish('success')
      if (!lease) schedule()
    },
  }
}
