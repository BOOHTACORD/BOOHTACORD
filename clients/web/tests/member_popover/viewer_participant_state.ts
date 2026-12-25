import { reactive, ref } from 'vue'
import { createPinia } from 'pinia'
import { useAuthorDirectory } from '../../src/identity/author_directory'
import { useMemberDirectory } from '../../src/identity/member_directory'
import type { OwnProfile } from '../../src/identity/profile_client'
import type { TopologyChannel } from '../../src/channel/topology_client'
import type { ScreenViewerCard } from '../../src/voice/screen_viewer_controller'
import type { VoiceVolumeParticipant } from '../../src/voice/voice_volume_controls'
import type { QaWatchEvent } from './roster_watch_support'
import { createVoiceCardMenuConnection, type QaVolumeEvent } from './voice_card_menu_connection'

// QA world + owner hand-off recording for the mounted viewer+panel fixture (issue #963 U09 B, Web
// packet 8 drawer follow-up): the fixture mounts the real production chain — the real
// useWorkspaceDrawers drawer chain, the real createParticipantSurfaceBoundary admission bridge and
// the root's computed shell bindings — so this leaf only fakes the external voice-connection
// boundary, holds the QA roster/cards and records the owner hand-offs (volume admission, watch id +
// media tags). No production owner is duplicated or copied here and no bridge refusal is hand-rolled.
export const channel = ref<TopologyChannel>({ id: 'qa-voice', name: 'Канал №1', kind: 'VOICE', position: 0, admissionClosed: false })
export const role = ref<'MEMBER' | 'ADMINISTRATOR'>('ADMINISTRATOR')
export const accountID = ref<string | undefined>('qa-self')
// The root's view state the admission boundary and the persistent-mount predicate read.
export const selectedDirectMessage = ref<{ id: string } | null>(null)
export const activePanel = ref<string>('none')
// The boundary's actor source: the root presents the profile's account id.
export const profile = ref<OwnProfile | null>({ account_id: 'qa-self', display_name: 'Вы' } as OwnProfile)
function stamp(participant: Omit<VoiceVolumeParticipant, 'token'>): VoiceVolumeParticipant {
  return { ...participant, token: participant.accountId ? { id: participant.id, accountId: participant.accountId, scope: 1, source: 1 } : null }
}
export const participants = reactive<VoiceVolumeParticipant[]>([
  stamp({ accountId: 'qa-member', deafened: false, id: 'qa-member', microphoneMuted: false, name: 'member', speaking: false, volume: 100 }),
  stamp({ accountId: 'qa-other', deafened: false, id: 'qa-other', microphoneMuted: true, name: 'other', speaking: false, volume: 100 }),
  stamp({ accountId: null, deafened: false, id: 'qa-session-guest', microphoneMuted: false, name: 'гость', speaking: false, volume: 100 }),
])
export const cards = reactive<ScreenViewerCard[]>([
  { accountId: 'qa-member', hasAudio: true, id: 'qa-member:screen', participantId: 'qa-member', participantName: 'member' },
  { accountId: 'qa-other', hasAudio: false, id: 'qa-other:screen', participantId: 'qa-other', participantName: 'other' },
])
export const watchEvents: QaWatchEvent[] = []
export const volumeEvents: QaVolumeEvent[] = []
export const dmEvents: { userID: string }[] = []
// The selected remote stream + one account-carrying watcher: the strip's audience and the selected
// viewer participant are the real presented state; the fake connection stays the source of the
// volume/watch hand-off recording. `active` stays mutable so a check can take the room away.
export const connection = {
  ...createVoiceCardMenuConnection({ cards, participants, watchEvents }),
  active: { channelId: 'qa-voice' } as { channelId: string } | null,
  selectedScreenStreamId: 'qa-member:screen',
  screenWatcherIds: ['qa-other'],
}
export const viewerPinia = createPinia()
// The author directory settles the strip's row avatars through the same accepted profile shape the
// screen_share_ui viewer fixture seeds, so the avatar owner is real and its route stays stubbed.
const authors = useAuthorDirectory(viewerPinia)
authors.acceptOwnProfile({ account_id: 'qa-member', login: 'member', display_name: 'member', role: 'MEMBER', avatar_url: '/avatar', profile_revision: 2 })
authors.acceptOwnProfile({ account_id: 'qa-other', login: 'other', display_name: 'other', role: 'MEMBER', avatar_url: '/avatar', profile_revision: 3 })
// The fixture plays the composition-root admission rule: an emitted record applies only through
// the CURRENT roster row carrying the very same render-bound stamp.
export function applyVolume(action: QaVolumeEvent['action'], participant: VoiceVolumeParticipant, volume: number): void {
  const current = participants.find((candidate) => candidate.accountId === participant.accountId)
  const emitted = participant.token
  const admitted = Boolean(current && emitted && current.token && emitted.id === current.token.id && emitted.accountId === current.token.accountId && emitted.scope === current.token.scope && emitted.source === current.token.source)
  if (current && admitted) current.volume = volume
  volumeEvents.push({ action, accountId: participant.accountId ?? '', volume, admitted })
}
interface QaWindow extends Window {
  __qaWatchEvents?: QaWatchEvent[]; __qaVolumeEvents?: QaVolumeEvent[]; __qaDmEvents?: { userID: string }[]
  __qaSetRole?: (value: 'MEMBER' | 'ADMINISTRATOR') => void; __qaChangeSession?: (accountId: string, sessionId: string) => void
  __qaRoster?: () => { id: string; accountId: string; volume: number }[]; __qaWarmMember?: (accountId: string) => Promise<void>
  __qaLeaveRoom?: () => void; __qaSetName?: (accountId: string, name: string) => void
}
const hooks = window as unknown as QaWindow
hooks.__qaWatchEvents = watchEvents
hooks.__qaVolumeEvents = volumeEvents
hooks.__qaDmEvents = dmEvents
hooks.__qaSetRole = (value) => { role.value = value }
hooks.__qaChangeSession = (accountId, sessionId) => {
  const participant = participants.find((candidate) => candidate.accountId === accountId)
  if (participant) { participant.id = sessionId; participant.token = { id: sessionId, accountId, scope: 1, source: 1 } }
}
hooks.__qaRoster = () => participants.map((candidate) => ({ id: candidate.id, accountId: candidate.accountId ?? '', volume: candidate.volume }))
// The production identity owner verifies a row lazily; warming settles the verified user id before
// the menu opens so the drift fence compares a stable identity, as the card/roster fixtures do.
hooks.__qaWarmMember = (accountId: string) => useMemberDirectory().ensureMember(accountId)
// The connection stops serving the room: the boundary's room admission refuses every entry before
// any drawer session survives — no surface opens against a room the connection no longer serves.
hooks.__qaLeaveRoom = () => { connection.active = null }
// Renaming a row re-measures the strip's name overflow through the very same live roster the strip
// presents, so the 200% scaled-text check can drive a name that actually truncates to its ellipsis.
hooks.__qaSetName = (accountId: string, name: string) => {
  const participant = participants.find((candidate) => candidate.accountId === accountId)
  if (participant) participant.name = name
}
// The 200% root-text case reuses the screen_share_ui fixture's scale parameter, so the scaled-text
// entry check drives the very same mounted viewer+panel.
if (new URLSearchParams(location.search).get('scale') === '200') document.documentElement.style.fontSize = '200%'