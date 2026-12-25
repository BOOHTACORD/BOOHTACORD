import { createSSRApp } from 'vue'
import { renderToString } from 'vue/server-renderer'
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

import VoicePrejoin from './VoicePrejoin.vue'

function source(relativePath: string): string {
  try { return readFileSync(new URL(relativePath, import.meta.url), 'utf8') }
  catch { return '' }
}

const RECOVERING = 'Восстанавливаем голосовое соединение'
const FRESH_JOINING = 'Входим в голос…'
const IDLE_INVITATION = 'Войти в голос'

async function render(voiceState: 'IDLE' | 'JOINING' | 'RECONNECTING', voiceRecovering = false): Promise<string> {
  return renderToString(createSSRApp(VoicePrejoin, {
    channelId: 'voice-fixture', voiceError: null, voiceState, voiceTransferRequired: false, voiceRecovering,
  }))
}

function title(html: string): string {
  return html.match(/<h3 id="voice-prejoin-title"[^>]*>([^<]*)<\/h3>/)![1]
}

// #965 U18 B packet 8: the prejoin card never presents an in-progress recovery as a fresh join.
// The recovery re-admission under JOINING and the recovery wait both announce the dock's restore
// vocabulary, name no room (the target identity is unavailable on this surface and must not be
// guessed from the selected room or a previous lease), and keep the join action a reachable
// intentional switch; a genuine fresh join keeps its own invitation.
describe('voice prejoin recovery vocabulary', () => {
  it('announces the recovery re-admission as an in-progress restore, never a fresh join or completion', async () => {
    const html = await render('JOINING', true)
    expect(title(html)).toBe(`${RECOVERING}…`)
    expect(html).not.toContain(FRESH_JOINING)
    expect(html).not.toContain(IDLE_INVITATION)
    expect(html).not.toContain('Восстановлено')
    expect(html.match(/aria-live="polite"/g)).toHaveLength(1)
  })

  it('announces the same recovery while the loop waits and keeps the join action reachable', async () => {
    const html = await render('RECONNECTING', true)
    expect(title(html)).toBe(`${RECOVERING}…`)
    expect(html).not.toContain(FRESH_JOINING)
    expect(html).not.toContain(IDLE_INVITATION)
    expect(html).toContain('>Войти</button>')
    expect(html).not.toContain('Подключаемся')
  })

  it('keeps the re-admission join busy through the one live claim without a second invitation', async () => {
    const html = await render('JOINING', true)
    expect(html).toContain('Подключаемся…')
    expect(html).not.toContain('>Войти</button>')
  })

  it('keeps the fresh join distinct from recovery in both of its phases', async () => {
    const joining = await render('JOINING')
    expect(title(joining)).toBe(FRESH_JOINING)
    expect(joining).not.toContain(RECOVERING)
    const idle = await render('IDLE')
    expect(title(idle)).toBe(IDLE_INVITATION)
    expect(idle).not.toContain(RECOVERING)
    expect(idle).toContain('>Войти</button>')
  })

  it('feeds the prejoin the owner recovering view through the composition chain', () => {
    expect(source('../workspace/WorkspaceMain.vue')).toContain(':voice-recovering="voiceConnection.recovering"')
    expect(source('../conversation/ConversationPane.vue')).toContain(':voice-recovering="voiceRecovering"')
    expect(source('./VoicePrejoin.vue')).toContain('voiceRecovering')
  })
})