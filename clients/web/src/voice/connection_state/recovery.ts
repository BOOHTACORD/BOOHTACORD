import type { VoiceJoinMode } from '../livekit_gateway'
import { RecoveryTelemetry, type RecoveryReason } from '../recovery_telemetry/state'

export interface VoiceRecoveryTarget {
  channelId: string
  leaseId: string
  joinMode: VoiceJoinMode
  deafened: boolean
  intentId?: string
}

export type RecoveryOutcome = 'restored' | 'retry' | 'stop' | 'access' | 'channel' | 'conflict'

// SDK reconnect is bounded. A second, cancellable layer fetches a fresh
// server-issued credential after long outages, without forcing a lease transfer.
export class VoiceRecoveryLoop {
  private epoch = 0
  private timer: ReturnType<typeof setTimeout> | null = null
  private target: VoiceRecoveryTarget | null = null
  private failures = 0
  private readonly releasedLeases = new Set<string>()

  constructor(
    private readonly attempt: (target: VoiceRecoveryTarget, current: () => boolean) => Promise<RecoveryOutcome>,
    private readonly waiting: () => void,
    private readonly random: () => number = Math.random,
    private readonly telemetry = new RecoveryTelemetry(),
    private readonly cancelIntent: (id: string, channel: string) => void = () => {},
  ) {}

  get active(): boolean { return this.target !== null }
  get channelId(): string | null { return this.target?.channelId ?? null }
  get leaseId(): string | null { return this.target?.leaseId ?? null }
  ownsReleasedLease(id: string): boolean { return this.releasedLeases.has(id) }
  rememberReleasedLease(id: string): void {
    this.releasedLeases.add(id)
    if (this.releasedLeases.size > 64) this.releasedLeases.delete(this.releasedLeases.values().next().value!)
  }

  start(target: VoiceRecoveryTarget): void {
    this.cancel()
    this.target = target
    this.telemetry.start()
    this.rememberReleasedLease(target.leaseId)
    const epoch = this.epoch
    this.waiting()
    this.schedule(target, epoch, 1000)
  }

  cancel(reason: RecoveryReason = 'other'): void {
    if (this.target?.intentId) this.cancelIntent(this.target.intentId, this.target.channelId)
    this.telemetry.finish('cancel', reason)
    this.epoch++
    if (this.timer !== null) clearTimeout(this.timer)
    this.timer = null
    this.target = null
    this.releasedLeases.clear()
    this.failures = 0
  }

  terminate(reason: RecoveryReason): void {
    this.telemetry.finish('terminal', reason)
    this.cancel()
  }

  private schedule(target: VoiceRecoveryTarget, epoch: number, delay: number): void {
    this.timer = setTimeout(() => {
      this.timer = null
      void this.recover(target, epoch)
    }, delay)
  }

  private async recover(target: VoiceRecoveryTarget, epoch: number): Promise<void> {
    const current = () => this.epoch === epoch && this.target === target
    if (!current()) return
    let outcome: RecoveryOutcome
    this.telemetry.attempt()
    try { outcome = await this.attempt(target, current) }
    catch { outcome = 'retry' }
    if (!current()) return
    if (outcome !== 'retry') {
      this.telemetry.finish(outcome === 'restored' ? 'success' : 'terminal',
        outcome === 'restored' ? 'none' : outcome === 'stop' ? 'other' : outcome)
      this.cancel()
      return
    }
    this.waiting()
    const base = Math.min(1000 * 2 ** Math.min(this.failures++, 5), 30000)
    const delay = Math.floor(base * (0.8 + this.random() * 0.4))
    this.telemetry.retry('network', delay)
    this.schedule(target, epoch, delay)
  }
}
