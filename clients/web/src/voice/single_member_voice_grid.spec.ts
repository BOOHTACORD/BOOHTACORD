import { describe, expect, it } from 'vitest'
import { createSSRApp } from 'vue'
import { renderToString } from 'vue/server-renderer'
import { createPinia } from 'pinia'

import VoiceParticipantVolumes from './VoiceParticipantVolumes.vue'

describe('connected voice room with only the local participant', () => {
  it('shows the self card without an extra empty-remote row', async () => {
    const html = await renderToString(createSSRApp(VoiceParticipantVolumes, {
      error: null,
      participants: [],
      screenStreams: [],
      selectedScreenStreamId: null,
      selfName: 'Оля',
      selfDeafened: false,
      selfMicrophoneMuted: false,
      selfMicrophoneUnavailable: false,
      selfSpeaking: false,
    }).use(createPinia()))

    expect(html).toContain('>Оля</span>')
    expect(html).not.toContain('Оля · вы')
    expect(html).toContain('data-testid="participant-card"')
    expect(html).not.toContain('Другие участники пока не подключены')
  })
})

it.each([1, 5, 10])('shows %i people in one roster without synthetic video or automatic selection', async count => {
  const participants = Array.from({ length: count - 1 }, (_, index) => ({
    accountId: 'account-' + index, id: 'peer-' + index, name: 'Очень длинное имя участника '.repeat(3) + index,
    microphoneMuted: index === 1, deafened: index === 2, speaking: index === 0, volume: 100,
  }))
  const html = await renderToString(createSSRApp(VoiceParticipantVolumes, {
    error: null, participants, selectedScreenStreamId: null, selfName: 'Оля', selfSpeaking: false,
    selfDeafened: false, selfMicrophoneMuted: false, selfMicrophoneUnavailable: true,
    screenStreams: participants.slice(0, 2).map(p => ({
      id: p.id + ':screen', participantId: p.id, participantName: p.name, hasAudio: true,
    })),
  }).use(createPinia()))
  expect(html.match(/data-testid="participant-card"/g)).toHaveLength(count)
  expect(html).not.toContain('participant-voice-placeholder')
  expect(html).toContain('>Вы</span>')
  expect(html).toContain('Микрофон недоступен')
  expect(html.match(/data-testid="participant-screen-preview"/g) ?? []).toHaveLength(Math.min(2, count - 1))
  expect(html).not.toContain('<video')
  if (count > 1) {
    expect(html).toContain('Говорит')
    expect(html).toContain('Не слышит участников')
    expect(html).toContain('Микрофон выключен')
    expect(html).toContain('aria-pressed="false"')
  }
})
