import { createSSRApp } from 'vue'
import { renderToString } from 'vue/server-renderer'
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

import ConnectionStatus from './Status.vue'
import { connectionStatus } from './model'

function source(relativePath: string): string {
  try { return readFileSync(new URL(relativePath, import.meta.url), 'utf8') }
  catch { return '' }
}

const CONNECTING = 'Голос подключается…'
const RECOVERING = 'Голос восстанавливается'

async function render(voice: 'JOINING' | 'RECONNECTING' | 'CONNECTED' | 'IDLE', voiceRecovering = false): Promise<string> {
  return renderToString(createSSRApp(ConnectionStatus, {
    chat: 'DISCONNECTED', voice, rosterAvailable: false, lastUpdatedAt: null, voiceRecovering,
  }))
}

// The voice row is the second role=status label (the chat row comes first; the roster row has no
// live role). SSR adds scoped data-v attributes after the declared ones, hence [^>]* before >.
function voiceRow(html: string): string {
  const rows = [...html.matchAll(/<p class="connection-status__label" role="status"[^>]*>([^<]*)<\/p>/g)].map((m) => m[1])
  return rows[1]
}

// #965 U18 B packet 9: the banner never presents an initial join as recovery. The owner's
// authoritative recovering view — the same signal the dock and the prejoin card consume —
// separates the recovery re-admission under JOINING from a genuine fresh join; the recovery
// wait keeps the restore line, the settled and offline lines stay untouched, and no room is
// named on this surface.
describe('connection status banner voice progress vocabulary', () => {
  it('marks a genuine initial join as connecting, never recovery', async () => {
    expect(connectionStatus('DISCONNECTED', 'JOINING', false, null, 0).voice).toBe(CONNECTING)
    expect(connectionStatus('DISCONNECTED', 'JOINING', false, null, 0, false, false).voice).toBe(CONNECTING)
    const html = await render('JOINING')
    expect(voiceRow(html)).toBe(CONNECTING)
    expect(html).not.toContain(RECOVERING)
  })

  it('marks the recovery re-admission under JOINING as recovery, never a fresh join', async () => {
    expect(connectionStatus('DISCONNECTED', 'JOINING', false, null, 0, false, true).voice).toBe(RECOVERING)
    const html = await render('JOINING', true)
    expect(voiceRow(html)).toBe(RECOVERING)
    expect(html).not.toContain(CONNECTING)
  })

  it('keeps the recovery wait honest with and without the owner flag', async () => {
    expect(connectionStatus('DISCONNECTED', 'RECONNECTING', false, null, 0).voice).toBe(RECOVERING)
    expect(connectionStatus('DISCONNECTED', 'RECONNECTING', false, null, 0, false, true).voice).toBe(RECOVERING)
    expect(voiceRow(await render('RECONNECTING', true))).toBe(RECOVERING)
  })

  it('leaves the settled, listener and offline lines untouched', () => {
    expect(connectionStatus('CONNECTED', 'CONNECTED', true, null, 0).voice).toBe('Голос подключён')
    expect(connectionStatus('CONNECTED', 'LISTENER', true, null, 0).voice).toBe('Голос подключён')
    expect(connectionStatus('DISCONNECTED', 'IDLE', false, null, 0, false, true).voice).toBe('Голос не подключён')
    expect(connectionStatus('DISCONNECTED', 'ERROR', false, null, 0).voice).toBe('Голос не подключён')
  })

  it('feeds the banner the owner recovering view through the composition root', () => {
    expect(source('../WorkspaceApp.vue')).toContain(':voice-recovering="voiceConnection.recovering"')
    expect(source('./Status.vue')).toContain('voiceRecovering')
    expect(source('./model.ts')).toContain('voiceRecovering')
  })
})