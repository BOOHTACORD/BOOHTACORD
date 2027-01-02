import { ref } from 'vue'

import { loadCurrentSession } from '../../identity/current_session'
import { normalizeAudioVolume } from '../audio_gain'
import { createVoiceSelfSpeaking } from '../voice_self_speaking'
import { VoiceVolumePreferences } from './preferences'

import type { AccountLoader, ParticipantVolumeRef, ParticipantVolumeTarget, VoiceVolumeSession } from './types'
import type { RemoteParticipantCard } from '../remote_participant_controller'
import { createVolumeReporter } from './reporting'
import { createVolumeView } from './view'

async function loadAuthenticatedAccount(): Promise<{ accountId: string }> {
  const session = await loadCurrentSession()
  if (!session) throw new Error('Сессия не найдена.')
  return session
}

export function createVoiceVolumeControls(
  session: VoiceVolumeSession,
  loadAccount: AccountLoader = loadAuthenticatedAccount,
  preferences = new VoiceVolumePreferences(),
) {
  const error = ref<string | null>(null)
  const report = createVolumeReporter()
  const stopStatus = preferences.onStatus(externalReset => {
    if (externalReset) { syncRemote(); syncScreen() }
    error.value = preferences.status === 'fallback' ? 'Настройки громкости недоступны; изменения действуют до выхода.' : null
    report(preferences.status)
  })
  const { participants, selectedScreenVolume, syncRemote, syncScreen } = createVolumeView(session, preferences, () => { error.value = 'Не удалось применить громкость. Разговор можно продолжить.'; report('error') }, participantTarget)
  const selfVoice = createVoiceSelfSpeaking(session)
  let stopRemote: () => void = () => undefined
  let stopScreen: () => void = () => undefined
  let revision = 0; let ownerScope = 0; let boundOwner: string | null = null
  // A same-owner rebind (global reset) keeps live tokens valid; only an owner transition advances the scope.
  function bindOwner(accountId: string): void { if (accountId !== boundOwner) { ownerScope += 1; boundOwner = accountId }; preferences.bind(accountId) }
  function unbindOwner(): void { ownerScope += 1; boundOwner = null; preferences.unbind() }

  async function start(): Promise<void> {
    stopRemote()
    stopScreen()
    selfVoice.stop()
    unbindOwner(); participants.value = []
    const current = ++revision
    error.value = null
    let ownAccountId: string | null = null
    try {
      ownAccountId = (await loadAccount()).accountId
      if (current !== revision) return
      bindOwner(ownAccountId)
    } catch {
      if (current !== revision) return
      unbindOwner()
      error.value = 'Не удалось загрузить настройки громкости; используется 100%.'
    }
    if (current !== revision) return
    stopRemote = session.participantCards()?.onChange(syncRemote) ?? (() => undefined)
    stopScreen = session.screenViewer()?.onChange(syncScreen) ?? (() => undefined)
    if (ownAccountId) selfVoice.start(ownAccountId)
    syncRemote()
    syncScreen()
  }

  function stop(): void {
    revision += 1
    stopRemote()
    stopScreen()
    selfVoice.stop()
    stopRemote = () => undefined
    stopScreen = () => undefined
    participants.value = []
    selectedScreenVolume.value = 100
    unbindOwner()
    error.value = null
  }

  async function reset(): Promise<void> {
    const current = revision
    try {
      const account = await loadAccount()
      if (current !== revision) return
      bindOwner(account.accountId)
      preferences.reset(); syncRemote(); syncScreen()
    } catch {
      if (current !== revision) return
      error.value = 'Не удалось сбросить настройки громкости.'
      report('error')
    }
  }
  function dispose(): void { stop(); stopStatus(); preferences.dispose() }

  function participantTarget(participant: RemoteParticipantCard): ParticipantVolumeTarget | null { return participant.accountId ? { id: participant.id, accountId: participant.accountId, scope: ownerScope, source: revision } : null }
  function admitTarget(ref: ParticipantVolumeRef): string | null {
    if (typeof ref === 'string') return participants.value.find((candidate) => candidate.id === ref)?.accountId ?? null
    if (ref.scope !== ownerScope || ref.source !== revision) return null
    return participants.value.find((candidate) => candidate.id === ref.id)?.accountId === ref.accountId ? ref.accountId : null
  }

  function applyToParticipantAccount(ref: ParticipantVolumeRef, apply: (accountId: string) => void): void {
    const accountId = admitTarget(ref)
    if (!accountId) return
    apply(accountId)
    syncRemote()
  }
  function setParticipantVolume(ref: ParticipantVolumeRef, percent: number): void { applyToParticipantAccount(ref, (accountId) => preferences.setParticipant(accountId, normalizeAudioVolume(percent))) }
  function restoreParticipantVolume(ref: ParticipantVolumeRef): void { applyToParticipantAccount(ref, (accountId) => preferences.restoreParticipant(accountId)) }
  function resetParticipantVolume(ref: ParticipantVolumeRef): void { applyToParticipantAccount(ref, (accountId) => preferences.resetParticipant(accountId)) }

  function setScreenVolume(percent: number): void {
    const viewer = session.screenViewer()
    if (!viewer?.selectedAccountId) return
    const volume = normalizeAudioVolume(percent)
    preferences.setScreen(viewer.selectedAccountId, volume)
    syncScreen()
  }

  return { reset, dispose, flush: () => preferences.flush(), error, participants, selfSpeaking: selfVoice.selfSpeaking, selectedScreenVolume, participantTarget, setParticipantVolume, restoreParticipantVolume, resetParticipantVolume, setScreenVolume, start, stop, syncScreen }
}
