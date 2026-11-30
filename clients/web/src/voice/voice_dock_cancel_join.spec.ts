import { createSSRApp } from 'vue'
import { renderToString } from 'vue/server-renderer'
import { expect, it } from 'vitest'

import VoiceDock from './VoiceDock.vue'

it('keeps cancellation available while recovery admission is pending', async () => {
  const html = await renderToString(createSSRApp(VoiceDock, {
    channel: null, activeSession: false, error: null, activationMode: 'VAD',
    deafened: false, deafenChanging: false, microphoneMuted: true,
    microphonePermissionDenied: false, state: 'RECONNECTING',
  }))
  expect(html).toContain('Отменить восстановление')
})

it('does not offer recovery cancellation during an ordinary initial join', async () => {
  const html = await renderToString(createSSRApp(VoiceDock, {
    channel: null, activeSession: false, error: null, activationMode: 'VAD',
    deafened: false, deafenChanging: false, microphoneMuted: true,
    microphonePermissionDenied: false, state: 'JOINING',
  }))
  expect(html).not.toContain('Отменить восстановление')
  expect(html).not.toContain('Отменить подключение')
})
