import { createSSRApp } from 'vue'
import { renderToString } from 'vue/server-renderer'
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

import VoiceDock from './VoiceDock.vue'
import type { TopologyChannel } from '../channel/topology_client'
import type { VoiceConnectionState } from './connection_store'

function source(relativePath: string): string {
  try { return readFileSync(new URL(relativePath, import.meta.url), 'utf8') }
  catch { return '' }
}

const room: TopologyChannel = { id: 'voice', name: 'Общая голосовая комната', kind: 'VOICE', position: 0, admissionClosed: false }
const JOINING = 'Подключаемся к голосовому каналу'
const RECONNECTING = 'Восстанавливаем голосовое соединение'

async function renderDock(state: VoiceConnectionState, extra: { channel?: TopologyChannel | null; activeSession?: boolean } = {}): Promise<string> {
  return renderToString(createSSRApp(VoiceDock, {
    channel: null, activeSession: false, error: null, activationMode: 'VAD', deafened: false,
    deafenChanging: false, microphoneMuted: true, microphonePermissionDenied: false, state, ...extra,
  }))
}

// #965 U18 B packet 7: the dock progress line keeps the initial join (admission/credential pending)
// apart from recovery (an in-progress restore that never claims completion), names no room the dock
// has not reached, and keeps a single live announcement at rest.
describe('VOICE dock join and recovery progress vocabulary', () => {
  it('presents an initial join as pending admission, never as recovery, success or disconnection', async () => {
    const html = await renderDock('JOINING')
    expect(html).toContain(JOINING)
    expect(html).not.toContain('Восстанавливаем')
    expect(html).not.toContain('Голос подключён')
    expect(html).not.toContain('Голос не подключён')
    expect(html).not.toContain('Отменить восстановление')
  })

  it('presents recovery as an in-progress restore with cancellation, never as a completed recovery', async () => {
    const html = await renderDock('RECONNECTING')
    expect(html).toContain(RECONNECTING)
    expect(html).toContain('Отменить восстановление')
    expect(html).not.toContain(JOINING)
    expect(html).not.toContain('Голос подключён')
    expect(html).not.toContain('Восстановлено')
    expect(html).not.toContain('role="alert"')
  })

  it('keeps the two progress lines distinct and announces each state through one live region', async () => {
    const joining = await renderDock('JOINING')
    const reconnecting = await renderDock('RECONNECTING')
    expect(joining).not.toContain(RECONNECTING)
    expect(joining.match(/role="status"/g)).toHaveLength(1)
    expect(reconnecting.match(/role="status"/g)).toHaveLength(1)
  })

  it('names no room while progress runs, even with a previous session still bound', async () => {
    const transferring = await renderDock('JOINING', { channel: room, activeSession: true })
    expect(transferring).not.toContain(room.name)
    const sdkReconnecting = await renderDock('RECONNECTING', { channel: room, activeSession: true })
    expect(sdkReconnecting).not.toContain(room.name)
  })

  it('feeds the dock the recovery-aware phase so a recovery re-admission never reads as a new join', () => {
    expect(source('../workspace/WorkspaceApp.vue')).toContain("voiceConnection.recovering ? 'RECONNECTING' : voiceConnection.state")
    expect(source('./attempt_owner/controller.ts')).toContain("(state.value === 'JOINING' || state.value === 'RECONNECTING') && recovery.active")
  })
})