import { describe, expect, it } from 'vitest'
import { createSSRApp } from 'vue'
import { renderToString } from 'vue/server-renderer'
import { createPinia } from 'pinia'
import ParticipantVolumeControls from './ParticipantVolumeControls.vue'
import VoiceParticipantVolumes from '../VoiceParticipantVolumes.vue'

const NO_ACCOUNT_REASON = 'У участника нет учётной записи — громкость недоступна'

async function cardHtml(): Promise<string> {
  return renderToString(createSSRApp(VoiceParticipantVolumes, {
    error: null,
    participants: [
      { accountId: 'acc-a', id: 'sid-a', name: 'Alice', microphoneMuted: false, deafened: false, speaking: false, volume: 135 },
      { accountId: null, id: 'guest', microphoneMuted: false, deafened: false, speaking: false, volume: 100 },
    ],
    screenStreams: [],
    selectedScreenStreamId: null,
    selfName: 'Вы',
    selfDeafened: false,
    selfMicrophoneMuted: false,
    selfMicrophoneUnavailable: false,
    selfSpeaking: false,
  }).use(createPinia()))
}

describe('participant volume controls', () => {
  it('renders the native 0-200 slider with the participant name, percentage text and explicit local actions', async () => {
    const html = await renderToString(createSSRApp(ParticipantVolumeControls, { participantName: 'Alice', volume: 135 }))
    expect(html).toContain('type="range"')
    expect(html).toContain('min="0"')
    expect(html).toContain('max="200"')
    expect(html).toContain('step="1"')
    expect(html).toContain('aria-label="Громкость участника Alice"')
    expect(html).toContain('aria-valuetext="135 процентов"')
    expect(html).toContain('>135%</output>')
    expect(html).toContain('Приглушить для меня')
    expect(html).toContain('Сбросить 100%')
    expect(html).not.toContain('Вернуть звук')
    expect(html).not.toMatch(/<button[^>]*disabled/)
    expect(html).toContain('не отключает его от комнаты')
  })
  it('shows the muted text state and the restore action at zero', async () => {
    const html = await renderToString(createSSRApp(ParticipantVolumeControls, { participantName: 'Alice', volume: 0 }))
    expect(html).toContain('Вернуть звук')
    expect(html).not.toContain('Приглушить для меня')
    expect(html).toContain('>0%</output>')
    expect(html).toContain('aria-valuetext="0 процентов"')
  })
  it('explains a disabled control instead of offering it', async () => {
    const html = await renderToString(createSSRApp(ParticipantVolumeControls, { participantName: 'Alice', volume: 100, disabled: true, disabledReason: 'Участник вышел из голосового канала — настройка недоступна' }))
    expect(html).toMatch(/<input[^>]*type="range"[^>]*disabled/)
    expect(html.match(/<button[^>]*disabled/g)).toHaveLength(2)
    expect(html).toContain('Участник вышел из голосового канала — настройка недоступна')
  })
  it('keeps the account-less voice card control disabled with the reason and the account card enabled', async () => {
    const html = await cardHtml()
    expect(html).toContain('aria-label="Громкость участника Alice"')
    expect(html).toContain(NO_ACCOUNT_REASON)
    expect(html.match(/type="range"[^>]*disabled/g)).toHaveLength(1)
    expect(html).toContain('Настройки громкости участника')
  })
})