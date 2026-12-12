import { vi } from 'vitest'
import type { ScreenViewerStream } from './screen_viewer_types'

export function sharedStream(options: { accountId?: string; ownerLeaseId?: string; participantId?: string; trackSid?: string } = {}): ScreenViewerStream {
  const participantId = options.participantId ?? 'voice-lease:lease-1'
  return {
    accountId: options.accountId ?? '11111111-1111-4111-8111-111111111111',
    hasAudio: false,
    id: `${participantId}:screen`,
    ownerLeaseId: options.ownerLeaseId ?? 'lease-1',
    participantId,
    participantName: 'Alice',
    video: { setSubscribed: vi.fn(), track: { attach: vi.fn(), detach: vi.fn() }, trackSid: options.trackSid ?? 'TR_owner' },
  }
}
