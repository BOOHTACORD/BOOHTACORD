import { reactive, ref } from 'vue'
import { createPinia } from 'pinia'
import { useAuthorDirectory } from '../../src/identity/author_directory'
import { useMemberDirectory } from '../../src/identity/member_directory'
import { sameVoiceToken } from '../../src/workspace/participant_actions/resolve'
import type { OwnProfile } from '../../src/identity/profile_client'
import type { TopologyChannel } from '../../src/channel/topology_client'
import type { ScreenViewerCard } from '../../src/voice/screen_viewer_controller'
import type { VoiceVolumeParticipant } from '../../src/voice/voice_volume_controls'
import type { ParticipantVolumeRef } from '../../src/voice/participant_volume/types'
import type { QaWatchEvent } from './roster_watch_support'
import { createVoiceCardMenuConnection, type QaVolumeEvent } from './voice_card_menu_connection'

// QA world + typed owner hand-off recording for the mounted parity fixture (issue #963 U09 B, Web
// packet 9): one world — the same actor, sessions and roster the prior packets use — drives all
// four accepted participant surfaces (voice tree, members list, participant card, viewer strip)
// through the real production shared surface boundary. This leaf only fakes the external voice
// connection boundary and records the owner hand-offs (volume admission, DM, watch id + media
// tags); no production owner is duplicated or copied here and no bridge, menu or resolver logic
// is re-implemented in fake test code.
export const channel = ref<TopologyChannel>({ id: 'qa-voice', name: 'Канал №1', kind: 'VOICE', position: 0, admissionClosed: false })
export const role = ref<'MEMBER' | 'ADMINISTRATOR'>('ADMINISTRATOR')
export const accountID = ref<string | undefined>('qa-self')
export const selectedDirectMessage = ref<{ id: string } | null>(null)
export const activePanel = ref<string>('none')
export const profile = ref<OwnProfile | null>({ account_id: 'qa-self', display_name: 'Вы' } as OwnProfile)
function stamp(participant: Omit<VoiceVolumeParticipant, 'token'>): VoiceVolumeParticipant {
  return { ...participant, token: participant.accountId ? { id: participant.id, accountId: participant.accountId, scope: 1, source: 1 } : null }
}
export const participants = reactive<VoiceVolumeParticipant[]>([
  stamp({ accountId: 'qa-member', deafened: false, id: 'qa-session-member', microphoneMuted: false, name: 'member', speaking: false, volume: 100 }),
  stamp({ accountId: 'qa-other', deafened: false, id: 'qa-session-other', microphoneMuted: true, name: 'other', speaking: false, volume: 100 }),
  stamp({ accountId: null, deafened: false, id: 'qa-session-guest', microphoneMuted: false, name: 'гость', speaking: false, volume: 100 }),
])
export const cards = reactive<ScreenViewerCard[]>([
  { accountId: 'qa-member', hasAudio: true, id: 'qa-member:screen', participantId: 'qa-session-member', participantName: 'member' },
  { accountId: 'qa-other', hasAudio: false, id: 'qa-other:screen', participantId: 'qa-session-other', participantName: 'other' },
])
export const watchEvents: QaWatchEvent[] = []
export const volumeEvents: QaVolumeEvent[] = []
export const dmEvents: { userID: string }[] = []
// The fixture plays the composition-root admission rule: an emitted record applies only through
// the CURRENT roster row carrying the very same render-bound stamp (the production guard's
// admission rule), so a departed or re-stamped row never receives the local volume.
export function applyVolume(action: QaVolumeEvent['action'], participant: VoiceVolumeParticipant, volume: number): void {
  const current = participants.find((candidate) => candidate.accountId === participant.accountId)
  const emitted = participant.token
  const admitted = Boolean(current && emitted && current.token && emitted.id === current.token.id && emitted.accountId === current.token.accountId && emitted.scope === current.token.scope && emitted.source === current.token.source)
  if (current && admitted) current.volume = volume
  volumeEvents.push({ action, accountId: participant.accountId ?? '', volume, admitted })
}
// The external volume owner's boundary: the production surface actions pass a row's render-bound
// stamp through untouched; the fake owner admits only the very same stamp — the production
// sameVoiceToken comparison — and records the typed hand-off, never re-minting from the row.
function applyByRef(action: QaVolumeEvent['action'], ref: ParticipantVolumeRef, percent: number): void {
  const current = participants.find((row) => row.token && sameVoiceToken(ref, row.token))
  if (current) applyVolume(action, current, percent)
  else volumeEvents.push({ action, accountId: '', volume: percent, admitted: false })
}
export const connection = reactive({
  ...createVoiceCardMenuConnection({ cards, participants, watchEvents }),
  active: { channelId: 'qa-voice' } as { channelId: string } | null,
  selectedScreenStreamId: null as string | null,
  screenWatcherIds: [] as string[],
  setParticipantVolume: (ref: ParticipantVolumeRef, percent: number) => applyByRef('set', ref, percent),
  restoreParticipantVolume: (ref: ParticipantVolumeRef) => applyByRef('restore', ref, 100),
  resetParticipantVolume: (ref: ParticipantVolumeRef) => applyByRef('reset', ref, 100),
})
export const parityPinia = createPinia()
// The author directory settles every surface's row avatars through the same accepted profile
// shape the viewer fixture seeds, so the avatar owner is real and its route stays stubbed.
const authors = useAuthorDirectory(parityPinia)
authors.acceptOwnProfile({ account_id: 'qa-member', login: 'member', display_name: 'member', role: 'MEMBER', avatar_url: '/avatar', profile_revision: 2 })
authors.acceptOwnProfile({ account_id: 'qa-other', login: 'other', display_name: 'other', role: 'MEMBER', avatar_url: '/avatar', profile_revision: 3 })
interface QaWindow extends Window {
  __qaVolumeEvents?: QaVolumeEvent[]; __qaDmEvents?: { userID: string }[]; __qaWatchEvents?: QaWatchEvent[]
  __qaRoster?: () => { id: string; accountId: string; volume: number }[]
  __qaSetRole?: (value: 'MEMBER' | 'ADMINISTRATOR') => void; __qaSetAccountID?: (value: string | undefined) => void
  __qaRemoveParticipant?: (accountId: string) => void; __qaChangeSession?: (accountId: string, sessionId: string) => void
  __qaSetCards?: (cards: ScreenViewerCard[]) => void; __qaSelectScreen?: (id: string | null) => void
  __qaWarmMember?: (accountId: string) => Promise<void>
}
const hooks = window as unknown as QaWindow
hooks.__qaVolumeEvents = volumeEvents
hooks.__qaDmEvents = dmEvents
hooks.__qaWatchEvents = watchEvents
hooks.__qaRoster = () => participants.map((candidate) => ({ id: candidate.id, accountId: candidate.accountId ?? '', volume: candidate.volume }))
hooks.__qaSetRole = (value) => { role.value = value }
hooks.__qaSetAccountID = (value) => { accountID.value = value }
hooks.__qaRemoveParticipant = (accountId) => {
  const index = participants.findIndex((candidate) => candidate.accountId === accountId)
  if (index >= 0) participants.splice(index, 1)
}
// The session/stamp replacement mirrors the roster owner's in-place row update: the very same row
// carries a new session id and token while the owner's card follows the session keeping the very
// same source id — a stale menu must never act on the replacement session.
hooks.__qaChangeSession = (accountId, sessionId) => {
  const participant = participants.find((candidate) => candidate.accountId === accountId)
  if (participant) { participant.id = sessionId; participant.token = { id: sessionId, accountId, scope: 1, source: 1 } }
  for (const card of cards) if (card.accountId === accountId) card.participantId = sessionId
}
hooks.__qaSetCards = (next) => { cards.splice(0, cards.length, ...next) }
// The selected stream is what switches the main view between the participant-card grid and the
// screen viewer with its participant strip — the very selection the real screen owner holds.
hooks.__qaSelectScreen = (id) => { connection.selectedScreenStreamId = id }
hooks.__qaWarmMember = (accountId) => useMemberDirectory().ensureMember(accountId)