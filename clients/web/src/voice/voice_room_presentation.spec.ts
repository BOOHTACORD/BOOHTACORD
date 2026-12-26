import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

function source(relativePath: string): string {
  try { return readFileSync(new URL(relativePath, import.meta.url), 'utf8') }
  catch { return '' }
}

describe('voice-room visual status and screen presentation', () => {
  it('gives mute and speaking states visible, explicit icon labels', () => {
    const status = source('./VoiceParticipantStatus.vue')
    expect(status).toContain('Микрофон выключен')
    expect(status).toContain('Микрофон недоступен')
    expect(status).toContain('Говорит')
    expect(status).toContain('is-speaking')
    expect(status).toContain('is-muted')
    expect(status).toContain('aria-hidden="true"')
  })

  it('presents the local participant with their nickname and speaking state', () => {
    const participants = source('./VoiceParticipantVolumes.vue')
    expect(participants).toContain(':speaking="selfSpeaking"')
    expect(participants).toContain('talking: selfSpeaking && !selfDeafened && !selfMicrophoneMuted && !selfMicrophoneUnavailable')
    expect(participants).not.toContain('`${name} · вы`')
    expect(participants).not.toContain('Это вы')
    expect(source('./attempt_owner/controller.ts')).toContain('selfSpeaking: volume.selfSpeaking')
    expect(source('../workspace/WorkspaceMain.vue')).toContain(':self-speaking="voiceConnection.selfSpeaking"')
    expect(source('../conversation/ConversationPane.vue')).toContain(':self-speaking="selfSpeaking"')
  })

  it('shows the local deafened state distinctly from microphone mute', () => {
    const status = source('./VoiceParticipantStatus.vue')
    const cards = source('./VoiceParticipantVolumes.vue')
    expect(status).toContain('deafened')
    expect(status).toContain('Не слышит участников')
    expect(status).toContain('is-deafened')
    expect(status).toContain('<svg v-else-if="deafened"')
    expect(status).not.toContain('voice-person-state-icons')
    expect(cards).toContain(':deafened="selfDeafened"')
    expect(source('../workspace/WorkspaceMain.vue')).toContain(':self-deafened="voiceConnection.deafened"')
    expect(source('../conversation/ConversationPane.vue')).toContain(':deafened="selfDeafened"')
  })

  it('keeps voice connected and provides a direct return to the participant room', () => {
    const pane = source('../conversation/ConversationPane.vue')
    const connected = source('./VoiceRoomConnected.vue')
    const viewer = source('./ScreenViewer.vue')
    const members = source('../workspace/WorkspaceMembersPanel.vue')
    expect(pane).toContain(`activeVoiceChannel?.id === voiceChannel.id && voiceState !== 'LEAVING' && (screenViewerCards.length || selectedScreenStreamId || screenViewerEnded)`)
    expect(pane).toContain(`!voiceIsActive || voiceState === 'LEAVING' || !selectedScreenStreamId`)
    expect(pane).toContain('!voiceChannel.admissionClosed && activeVoiceChannel?.id === voiceChannel.id')
    expect(pane).not.toContain('<VoiceParticipantStrip')
    expect(pane).toContain('voiceVolumeParticipants.length + 1')
    expect(viewer).toContain('<ScreenViewerParticipantStrip')
    expect(viewer).toContain(':participants="participants"')
    expect(connected).toContain('<VoiceRoomFooter')
    expect(pane).toContain('Голосовой канал · сейчас: ${voiceRoster.participants.length}')
    expect(pane).toContain('Голосовой канал · состав недоступен')
    expect(viewer).toContain('participantAudioMessage(deafened)')
    expect(viewer).toContain('К участникам')
    expect(viewer).toContain('<video ref="video" v-show="selectedId"')
    expect(source('../workspace/WorkspaceMembersPanel.vue')).toContain('selfMicrophoneUnavailable')
    expect(members).toContain('Микрофон выключен')
    expect(members).toContain('Говорит')
  })

  it('embeds screen thumbnails in participant cards and keeps the switcher in the active viewer', () => {
    const connected = source('./VoiceRoomConnected.vue')
    const rail = source('./ScreenViewerRail.vue')
    const participants = source('./VoiceParticipantVolumes.vue')
    const preview = source('./ParticipantScreenPreview.vue')
    const viewer = source('./ScreenViewer.vue')
    const styles = source('../design/voice_participant_screens.css')

    expect(connected).not.toContain('<ScreenViewerRail')
    expect(connected).not.toContain('show-return-to-voice')
    expect(connected).not.toContain('room-watch-primary')
    expect(participants).toContain('<ParticipantScreenPreview')
    expect(participants).not.toContain('participant-voice-placeholder')
    expect(participants).toContain('participant--voice-only')
    expect(preview).toContain('screen.thumbnailUrl')
    expect(preview).toContain('screenPreviewCardVisibility.setCardVisible')
    expect(preview).toContain(':data-screen-preview-lease="leaseId"')
    expect(participants).not.toContain('Смотреть экран')
    expect(styles).toContain('.participant-screen-preview')
    expect(styles).toContain('aspect-ratio: 16 / 9')
    expect(styles).toContain('width: 1rem; height: 1rem')
    expect(rail).toContain('<h3>Демонстрации в канале</h3>')
    expect(rail).toContain('stream.thumbnailUrl')
    expect(viewer).toContain('<ScreenViewerRail')
  })

  it('distinguishes an unselected view from a selected but not joined voice room', () => {
    const panel = source('../workspace/WorkspaceMembersPanel.vue')
    expect(panel).toContain('selectedVoiceChannel')
    expect(panel).toContain('Подключитесь к каналу, чтобы увидеть его участников.')
    expect(panel).toContain('Участники гильдии')
    expect(source('../workspace/WorkspaceApp.vue')).toContain(':selected-voice-channel="selectedChannel?.kind === \'VOICE\' ? selectedChannel : null"')
  })

  it('exposes a fullscreen action and visible feedback on the stage', () => {
    const viewer = source('./ScreenViewer.vue')
    expect(viewer).toContain('Включить полноэкранный режим')
    expect(viewer).toContain('Выйти из полноэкранного режима')
    expect(viewer).toContain('aria-live="polite"')
    expect(viewer).not.toContain('<button type="button" aria-label="Вернуть просмотр в приложение"')
    expect(viewer).not.toContain('Вернуть в окно канала')
    expect(viewer).toContain('aria-label="К участникам"')
    expect(viewer).not.toContain('screen-diagnosis-toggle')
    expect(viewer).toContain('update:expanded')
    expect(viewer).toContain('Escape')
    expect(source('./ScreenMiniToolbar.vue')).toContain('Вернуть просмотр в приложение')
    expect(source('../conversation/ConversationPane.vue')).toContain('voice-room--screen-expanded')
    expect(source('../conversation/ConversationPane.vue')).toContain(':disabled="!screenExpanded && !(miniVisible && activeMiniPlayerTarget)"')
  })

  it('uses one setup dialog and selected profile from the room and persistent voice dock', () => {
    const pane = source('../conversation/ConversationPane.vue')
    const workspace = source('../workspace/WorkspaceApp.vue')
    const main = source('../workspace/WorkspaceMain.vue')
    const dock = source('./VoiceDock.vue')

    expect(source('./VoiceRoomControls.vue')).toContain('function activateScreenShare(event: MouseEvent)')
    expect(source('./VoiceRoomControls.vue')).toContain("emit('startScreen', props.selectedScreenProfile)")
    expect(source('./VoiceRoomControls.vue')).toContain("emit('captureUnavailable', captureMessage)")
    expect(pane).toContain('@change-quality="emit(\'startScreen\', screenProfile ?? selectedScreenProfile)"')
    expect(main).toContain(':selected-screen-profile="selectedScreenProfile"')
    expect(workspace).toContain('@start-screen="openScreenShareSetup"')
    expect(workspace).toContain('@start="confirmScreenShare"')
    expect(workspace).toContain(':screen-share-state="voiceConnection.screenState"')
    expect(workspace).toContain('@stop-screen="voiceConnection.stopScreen"')
    expect(dock).toContain('<VoiceRoomControls')
    expect(source('./VoiceRoomControls.vue')).toContain("transitioning || voiceState === 'RECONNECTING' || screenBusy")
  })

  it('sizes video to the stage without cropping and preserves compact roster access', () => {
    const styles = source('../design/voice.css')
    const shell = source('../design/responsive_shell.css')
    expect(styles).toContain('object-fit: contain')
    expect(styles).toContain('.screen-stage:fullscreen')
    expect(styles).toContain('.voice-room--screen-expanded')
    expect(styles).toContain('position: fixed;')
    expect(styles).toContain('.voice-participant-strip')
    expect(shell).toContain('grid-template-columns: var(--gc-layout-nav-small) minmax(0, 1fr)')
    expect(shell).toContain('width: min(320px, calc(100% - 32px))')
  })

  // #965 U18 B packet 5: the settled screen outcome (cancelled picker / ended source) renders as
  // a neutral status line carried through the same composition edges as the screen state; the
  // error line keeps the danger styling and only real failures use it.
  it('presents the settled screen outcome as a neutral status line apart from the error line', () => {
    const connected = source('./VoiceRoomConnected.vue')
    expect(connected).toContain('<p v-if="screenNotice" class="state screen-outcome-notice" role="status">{{ screenNotice }}</p>')
    expect(connected).toContain('<p v-if="screenError" class="state state-error" role="alert">{{ screenError }}</p>')
    const pane = source('../conversation/ConversationPane.vue')
    expect(pane).toContain(':screen-notice="screenNotice"')
    expect(source('../workspace/WorkspaceMain.vue')).toContain(':screen-notice="voiceConnection.screenNotice"')
  })
})
