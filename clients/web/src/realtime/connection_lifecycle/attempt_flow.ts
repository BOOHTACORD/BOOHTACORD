import { startTracedCompletion, type RealtimeTrigger } from '../../telemetry/client_tracing'
import type { ActionScope } from '../../telemetry/action_scope/scope'

export class RealtimeFlowAttempts {
  private previous: ActionScope | undefined
  private hadReady = false
  private recoveryStarted: number | undefined
  trigger: RealtimeTrigger | undefined

  begin(retryAttempt: number): ReturnType<typeof startTracedCompletion> {
    const operation = this.hadReady || retryAttempt > 0 ? 'realtime.reconnect' : 'realtime.connect'
    const result = startTracedCompletion(operation, this.trigger, this.previous)
    this.previous = result.scope
    return result
  }

  disrupted(): void { if (this.hadReady && this.recoveryStarted === undefined) this.recoveryStarted = performance.now() }
  duration(): number | undefined {
    if (this.recoveryStarted === undefined) return
    return Math.min(604800000, Math.max(0, Math.round(performance.now() - this.recoveryStarted)))
  }
  ready(): void { this.previous = undefined; this.hadReady = true; this.recoveryStarted = undefined }
  reset(): void { this.previous = undefined; this.hadReady = false; this.trigger = undefined; this.recoveryStarted = undefined }
}
