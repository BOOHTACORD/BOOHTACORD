import { loadCurrentSession } from '../../identity/current_session'
import { boundedSessionCheck } from '../socket_attempt'
import type { RealtimeConnectOptions } from '../realtime_connection_types'
import { ActionScope } from '../../telemetry/action_scope/scope'

export function createSessionRecovery(check: RealtimeConnectOptions['checkSession'], expired: () => void, schedule: () => void) {
  let cancelPending = () => {}
  return {
    cancel(): void { cancelPending() },
    async check(isCurrent: () => boolean): Promise<void> {
      let valid: boolean | null = null
      let failed = false
      const flow = new ActionScope('realtime.session_check')
      flow.step('authorize')
      const pending = boundedSessionCheck(check ?? (async signal => (await loadCurrentSession(undefined, signal)) !== null))
      cancelPending = pending.cancel
      try { valid = await pending.result }
      catch { failed = true /* A network failure does not prove session revocation. */ }
      finally { if (cancelPending === pending.cancel) cancelPending = () => {} }
      if (!isCurrent()) { flow.finish('superseded', 'generation_changed'); return }
      if (valid === false) { flow.finish('rejected', 'auth_revoked'); expired(); return }
      if (valid === null) flow.finish(failed ? 'failed' : 'timeout', 'session_check_inconclusive')
      else flow.finish('success')
      schedule()
    },
  }
}
