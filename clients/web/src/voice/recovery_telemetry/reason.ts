import type { VoiceLeaseRevocationReason } from '../voice_lease_revocation_reason'
import type { RecoveryReason } from './state'

export function recoveryTerminalReason(reason: VoiceLeaseRevocationReason | 'TRANSPORT'): RecoveryReason {
  if (reason === 'CHANNEL_CLOSED') return 'channel'
  if (reason === 'TRANSFER') return 'conflict'
  if (['KICK', 'BANNED', 'SESSION_REVOKED', 'LOGOUT'].includes(reason)) return 'access'
  return 'other'
}
