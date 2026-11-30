import { VoiceRequestError } from '../admission_client'
import { defaultAdmission } from '../room_admission/defaults'
import type { VoiceJoinMode } from '../livekit_gateway'
import type { RecoveryOutcome, VoiceRecoveryTarget } from './recovery'

interface RecoveryContext {
  serverDisconnected(): boolean
  activeChannelId(): string | undefined
  hasActive(): boolean
  join(channel: string, transfer: boolean, mode: VoiceJoinMode, allowTransfer: boolean, recovering: boolean, intentId?: string): Promise<void>
  restoreDeafen(): Promise<unknown>
  rememberLease(id: string): void
  leaseId(): string | null
  lastFailure(): unknown
  denyAccess(): void
}

export function createRecoveryAttempt(context: RecoveryContext) {
  return async (target: VoiceRecoveryTarget, current: () => boolean): Promise<RecoveryOutcome> => {
    if (!current() || context.serverDisconnected() || context.hasActive()) return 'stop'
    let released = false
    try {
      await defaultAdmission.release(target.leaseId)
      released = true
    } catch (cause) {
      if (cause instanceof VoiceRequestError && cause.status === 404) released = true
      if (cause instanceof VoiceRequestError && (cause.status === 401 || cause.status === 403)) {
        if (current() && !context.serverDisconnected() && !context.hasActive()) context.denyAccess()
        return 'access'
      }
    }
    if (!current() || context.serverDisconnected()) return 'stop'
    if (!released) return 'retry'
    target.intentId ??= crypto.randomUUID()
    await context.join(target.channelId, false, target.joinMode, false, true, target.intentId)
    if (!current() || context.serverDisconnected()) return 'stop'
    if (context.activeChannelId() === target.channelId) {
      target.intentId = undefined
      if (target.deafened) await context.restoreDeafen()
      return 'restored'
    }
    const lease = context.leaseId()
    if (lease && lease !== target.leaseId) {
      context.rememberLease(lease)
      // Cleanup can fail after a new lease is acquired; release that exact lease next.
      target.leaseId = lease
      target.intentId = undefined
    }
    const failure = context.lastFailure()
    if (failure instanceof VoiceRequestError) {
      if ([401, 403].includes(failure.status)) return 'access'
      if (failure.status === 404) return 'channel'
      if (failure.status === 409) return 'conflict'
    }
    return 'retry'
  }
}
