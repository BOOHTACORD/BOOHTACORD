import { tracedFetch } from '../../telemetry/client_tracing'
import { cancelVoiceRecoveryIntent, RecoveryIntentUnsupported, VoiceRequestError } from '../admission_client'
import { withRequestDeadline } from './request_deadline'

// Cancellation retries never join media and are scoped to the exact intent.
export function cancelPendingRecoveryIntent(id: string, channel: string): void {
  let delay = 1000
  const attempt = async () => {
    try {
      await withRequestDeadline(signal => cancelVoiceRecoveryIntent(id, channel,
        (url, init) => tracedFetch(url, { ...init, signal })))
    } catch (error) {
      if (error instanceof RecoveryIntentUnsupported ||
          (error instanceof VoiceRequestError && [400, 401, 403, 404].includes(error.status))) return
      setTimeout(attempt, delay)
      delay = Math.min(delay * 2, 30000)
    }
  }
  void attempt()
}
