import { reportRecovery } from './submit'

export type RecoveryEvent = 'start' | 'retry' | 'success' | 'cancel' | 'terminal'
export type RecoveryReason = 'none' | 'network' | 'access' | 'conflict' | 'channel' | 'user' | 'other'
export interface RecoveryRecord { event: RecoveryEvent; reason: RecoveryReason; attempt: number; durationMs: number; delayMs: number }

export class RecoveryTelemetry {
  private started: number | null = null
  private attempts = 0
  constructor(private readonly report: (record: RecoveryRecord) => void = reportRecovery,
    private readonly clock: () => number = () => performance.now()) {}

  start(): void { this.started = this.clock(); this.attempts = 0; this.emit('start', 'none') }
  attempt(): void { if (this.started !== null) this.attempts = Math.min(this.attempts + 1, 10000) }
  retry(reason: RecoveryReason, delayMs: number): void { this.emit('retry', reason, delayMs) }
  finish(event: 'success' | 'cancel' | 'terminal', reason: RecoveryReason): void {
    if (this.started === null) return
    this.emit(event, reason)
    this.started = null
  }
  private emit(event: RecoveryEvent, reason: RecoveryReason, delay = 0): void {
    if (this.started === null) return
    const durationMs = Math.min(604800000, Math.max(0, Math.floor(this.clock() - this.started)))
    const delayMs = Math.min(36000, Math.max(0, Math.floor(delay)))
    try { this.report({ event, reason, attempt: this.attempts, durationMs, delayMs }) } catch { /* Diagnostics never alter media. */ }
  }
}
