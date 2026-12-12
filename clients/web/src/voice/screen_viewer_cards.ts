import type { createScreenReceiverReader } from './screen_receiver_reader'
import type { SelectedScreenTelemetry } from './screen_receiver_telemetry'
import type { ScreenViewerCard, ScreenViewerStream, ScreenViewerWatcher } from './screen_viewer_types'

export function screenCards(
  streams: ScreenViewerStream[],
  selectedId: string | null,
  senderTelemetry: SelectedScreenTelemetry,
  thumbnailUrls: Map<string, string>,
  receiverReader: ReturnType<typeof createScreenReceiverReader>,
): ScreenViewerCard[] {
  return streams.map(({ accountId, descriptor, hasAudio, id, isLocal, ownerLeaseId, participantId, participantName, profileSource, targetProfile, video }) => ({
    ...(accountId ? { accountId } : {}), hasAudio, id, ...(isLocal === undefined ? {} : { isLocal }), participantId, participantName,
    ...(ownerLeaseId ? { ownerLeaseId } : {}),
    ...(descriptor ? { descriptor } : {}), ...(profileSource ? { profileSource } : {}),
    ...(targetProfile ? { targetProfile } : {}), ...(video.isMuted === true ? { videoMuted: true } : {}),
    ...(id === selectedId && senderTelemetry.current() ? { senderTelemetry: senderTelemetry.current() } : {}),
    ...(thumbnailUrls.get(participantId) ? { thumbnailUrl: thumbnailUrls.get(participantId) } : {}),
    ...(!isLocal && video.track?.getReceiverStats ? { readReceiverStats: receiverReader(video.track) } : {}),
  }))
}

export function sameWatchers(previous: ScreenViewerWatcher[], current: ScreenViewerWatcher[]): boolean {
  return current.length === previous.length && current.every((watcher, index) => {
    const before = previous[index]
    return before?.id === watcher.id && before.accountId === watcher.accountId && before.name === watcher.name
  })
}
