import { reactive, ref } from 'vue'
import { useMemberDirectory } from '../../src/identity/member_directory'
import type { TopologyChannel } from '../../src/channel/topology_client'
import type { ScreenViewerCard } from '../../src/voice/screen_viewer_controller'
import type { VoiceVolumeParticipant } from '../../src/voice/voice_volume_controls'

// QA state + owner hand-off recording for the mounted-boundary voice-tree fixture (issue #963
// U09 B follow-up): the fixture mounts the real useWorkspaceDrawers composable, the real tree, the
// real panel gated by the real production mount predicate, the real scrim and the real production
// bridge. This leaf only fakes the voice connection, drives the root's view state (direct message /
// panel), moves the world mid-reveal and records the owner hand-offs (volume admission, DM) — no
// production owner is duplicated or copied here and no bridge refusal is hand-rolled.
export const memberSession = 'qa-session-member'
export const channel = ref<TopologyChannel>({ id: 'qa-voice', name: 'Канал №1', kind: 'VOICE', position: 0, admissionClosed: false })
export const selected = ref<TopologyChannel>(channel.value)
export const role = ref<'MEMBER' | 'ADMINISTRATOR'>('ADMINISTRATOR')
export const accountID = ref<string | undefined>('qa-self')
// The root's view state: a direct message or an open panel unmounts the members panel (the only
// visible surface of the participant menu, the profile popover and the kick feedback).
export const selectedDirectMessage = ref<{ id: string; otherParticipantDisplayName: string } | null>(null)
export const activePanel = ref<string>('none')
// The connection's phase: LEAVING empties the roster exactly like the volume owner's stop().
export const voiceState = ref<'CONNECTED' | 'LEAVING'>('CONNECTED')
const stamp = (participant: Omit<VoiceVolumeParticipant, 'token'>): VoiceVolumeParticipant => ({ ...participant, token: participant.accountId ? { id: participant.id, accountId: participant.accountId, scope: 1, source: 1 } : null })
export const participants = reactive<VoiceVolumeParticipant[]>([stamp({ accountId: 'qa-member', deafened: false, id: memberSession, microphoneMuted: false, name: 'member', speaking: false, volume: 100 }), stamp({ accountId: null, deafened: false, id: 'qa-session-guest', microphoneMuted: false, name: 'гость', speaking: false, volume: 100 })])
export const cards = reactive<ScreenViewerCard[]>([{ accountId: 'qa-member', hasAudio: true, id: 'qa-member:screen', participantId: memberSession, participantName: 'member' }])
// The settings view's unsaved draft: the fixture's profile stand-in renders this input, so a
// surface session must leave the very same draft value untouched.
export const profileDraft = ref('')
export const volumeEvents: { action: string; accountId: string; volume: number; admitted: boolean }[] = []
export const dmEvents: { type: string; userID: string }[] = []
// The reveal gate delays only the hand-off so a test can move the world mid-reveal; the production
// hand-off revalidation is the very code under test. With no hold the timing is the real one.
let heldReveal: Promise<void> | null = null
let releaseReveal: (() => void) | null = null
export function holdReveal(): void { if (!heldReveal) heldReveal = new Promise<void>((resolve) => { releaseReveal = resolve }) }
export function releaseHeldReveal(): void { const release = releaseReveal; releaseReveal = null; const gate = heldReveal; heldReveal = null; release?.() }
export function takeRevealGate(): Promise<void> | null { const gate = heldReveal; heldReveal = null; return gate }
export function applyVolume(action: string, participant: VoiceVolumeParticipant, volume: number): void {
  const current = participants.find((candidate) => candidate.accountId === participant.accountId)
  const emitted = participant.token
  const admitted = Boolean(current && emitted && current.token && emitted.id === current.token.id && emitted.accountId === current.token.accountId && emitted.scope === current.token.scope && emitted.source === current.token.source)
  if (current && admitted) current.volume = volume
  volumeEvents.push({ action, accountId: participant.accountId ?? '', volume, admitted })
}
export function createQaConnection() {
  return {
    get state(): 'CONNECTED' | 'LEAVING' { return voiceState.value },
    // Production keeps `active` set until the leave resolves (attempt owner), so a leaving session
    // that still carries its rows is refused by the phase admission alone — never by the room one.
    get active(): { channelId: string } | null { return { channelId: channel.value.id } },
    microphoneMuted: false, microphonePermissionDenied: false, deafened: false, selfSpeaking: false,
    voiceVolumeParticipants: participants, screenViewerCards: cards,
  }
}
interface QaWindow extends Window {
  __qaVolumeEvents?: typeof volumeEvents; __qaDmEvents?: typeof dmEvents
  __qaRemoveParticipant?: (accountId: string) => void; __qaWarmMember?: (accountId: string) => Promise<void>
  __qaRoster?: () => { id: string; accountId: string; volume: number }[]
  __qaChangeSession?: (accountId: string, sessionId: string) => void; __qaSetAccountID?: (value: string | undefined) => void
  __qaSwitchRoom?: (id: string, name: string) => void; __qaSwitchRoomKeepRoster?: (id: string, name: string) => void
  __qaSelectDirectMessage?: () => void; __qaOpenPanel?: (panel: 'admin' | 'audio' | 'profile' | 'search') => void
  __qaToggleNav?: () => void; __qaHoldReveal?: () => void; __qaReleaseReveal?: () => void; __qaVoiceLeaving?: () => void
  __qaVoiceLeavingKeepRoster?: () => void; __qaView?: () => { dm: boolean; panel: string }
}
export function registerTreeSurfaceHooks(closeDrawersForNavigation: () => void, toggleNavigation: () => void): void {
  const hooks = window as unknown as QaWindow
  hooks.__qaVolumeEvents = volumeEvents; hooks.__qaDmEvents = dmEvents
  hooks.__qaRemoveParticipant = (accountId) => { const index = participants.findIndex((candidate) => candidate.accountId === accountId); if (index >= 0) participants.splice(index, 1) }
  hooks.__qaWarmMember = (accountId) => useMemberDirectory().ensureMember(accountId)
  hooks.__qaRoster = () => participants.map((candidate) => ({ id: candidate.id, accountId: candidate.accountId ?? '', volume: candidate.volume }))
  // The session/stamp replacement mirrors the roster owner's in-place row update: the very same row
  // carries a new session id and token, so a bridge comparing copied stamps must refuse it.
  hooks.__qaChangeSession = (accountId, sessionId) => {
    const participant = participants.find((candidate) => candidate.accountId === accountId)
    if (participant) { participant.id = sessionId; participant.token = { id: sessionId, accountId, scope: 1, source: 1 } }
    for (const card of cards) if (card.accountId === accountId) card.participantId = sessionId
  }
  hooks.__qaSetAccountID = (value) => { accountID.value = value }
  // The room move mirrors the connection leaving the old room: the connection follows the new room
  // and the old room's roster leaves with it, so the clicked row is no longer admitted anywhere.
  hooks.__qaSwitchRoom = (id, name) => { channel.value = { id, name, kind: 'VOICE', position: 0, admissionClosed: false }; participants.splice(0, participants.length) }
  // The room move that keeps the roster rows: the connection and the selection follow the new room
  // (the panel keeps rendering its roster section) while the old room's rows stay in place with
  // their very same session ids — the session-id reuse the copied stamp alone cannot see; only the
  // room admission can refuse it.
  hooks.__qaSwitchRoomKeepRoster = (id, name) => { channel.value = { id, name, kind: 'VOICE', position: 0, admissionClosed: false }; selected.value = channel.value }
  // The view moves mirror the production navigation owner's drawer side effects: both close the
  // drawer session before the panel/DM state changes, exactly like selectDirectMessage/togglePanel.
  hooks.__qaSelectDirectMessage = () => { closeDrawersForNavigation(); selectedDirectMessage.value = { id: 'qa-dm', otherParticipantDisplayName: 'peer' }; activePanel.value = 'none' }
  hooks.__qaOpenPanel = (panel) => { closeDrawersForNavigation(); activePanel.value = activePanel.value === panel ? 'none' : panel }
  // The mobile flow opens the nav drawer through the composable's real toggle; the closed mobile
  // drawer hides the tree (display:none), so the narrow tests reach the rows through this hook.
  hooks.__qaToggleNav = () => toggleNavigation()
  hooks.__qaHoldReveal = () => holdReveal()
  hooks.__qaReleaseReveal = () => releaseHeldReveal()
  // The leaving phase empties the roster the way the volume owner's stop() does at LEAVING.
  hooks.__qaVoiceLeaving = () => { voiceState.value = 'LEAVING'; participants.splice(0, participants.length) }
  // The leaving phase that keeps the roster and the room exactly in place: nothing but the phase
  // admission can refuse this hand-off — the stamp, the room and the rows all still look valid.
  hooks.__qaVoiceLeavingKeepRoster = () => { voiceState.value = 'LEAVING' }
  // The root's view state the specs read back: a surface session must leave the selected DM and the
  // open panel exactly as they were.
  hooks.__qaView = () => ({ dm: selectedDirectMessage.value !== null, panel: activePanel.value })
}