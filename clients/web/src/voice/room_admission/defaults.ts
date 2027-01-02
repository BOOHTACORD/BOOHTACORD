import { acquireVoiceLease, issueLiveKitCredential, releaseVoiceLease } from '../admission_client'
import type { VoiceAdmission } from '../voice_session_types'
import { tracedFetch } from '../../telemetry/client_tracing'
import { withRequestDeadline } from './request_deadline'

export const defaultAdmission: VoiceAdmission = {
  acquire: (channelId, transfer, intentId) => withRequestDeadline(signal => acquireVoiceLease(channelId, transfer,
    (url, init) => tracedFetch(url, { ...init, signal }), intentId)),
  credential: leaseId => withRequestDeadline(signal => issueLiveKitCredential(leaseId,
    (url, init) => tracedFetch(url, { ...init, signal }))),
  release: (leaseId, participantSid) => withRequestDeadline(signal => releaseVoiceLease(leaseId,
    (url, init) => tracedFetch(url, { ...init, signal }), undefined, participantSid)),
}
