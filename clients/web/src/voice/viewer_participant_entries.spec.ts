import { describe, expect, it } from 'vitest'
import { createSSRApp } from 'vue'
import { renderToString } from 'vue/server-renderer'
import { createPinia } from 'pinia'
import ScreenViewerParticipantStrip from './ScreenViewerParticipantStrip.vue'
import type { VoiceVolumeParticipant } from './voice_volume_controls'

/** The viewer-strip entries of the accepted participant menu (issue #963 U09 B, Web packet 8):
 * every account-carrying strip row gets a real profile trigger and a trailing menu trigger, while
 * the self row and the account-less row stay entry-free (or disabled) exactly like the roster rows
 * and the participant cards — the verified account is carried separately from the session id, and
 * no entry is ever inferred from the session id. */
function participant(over: Partial<VoiceVolumeParticipant> & { id: string }): VoiceVolumeParticipant {
  return { accountId: null, deafened: false, microphoneMuted: false, name: undefined, speaking: false, volume: 100, ...over }
}
async function stripHtml(): Promise<string> {
  return renderToString(createSSRApp(ScreenViewerParticipantStrip, {
    participants: [
      participant({ accountId: 'acc-a', id: 'sid-a', name: 'Alice', token: { id: 'sid-a', accountId: 'acc-a', scope: 1, source: 1 } }),
      participant({ id: 'guest', name: 'гость' }),
    ],
    screens: [],
    selectedId: null,
    selfDeafened: false,
    selfMicrophoneMuted: false,
    selfMicrophoneUnavailable: false,
    selfName: 'Вы',
    selfSpeaking: false,
    ownScreenSharing: false,
  }).use(createPinia()))
}

describe('screen viewer participant strip menu entries', () => {
  it('gives every account-carrying strip row a profile trigger and a trailing menu trigger', async () => {
    const html = await stripHtml()
    expect(html).toContain('aria-label="Профиль: Alice"')
    expect(html).toContain('data-testid="viewer-participant-menu-trigger"')
    expect(html).toContain('aria-label="Действия участника Alice"')
    expect(html.match(/data-testid="viewer-participant-menu-trigger"/g)).toHaveLength(1)
  })

  it('keeps the account-less row entry-free with the profile control disabled and no menu trigger', async () => {
    const html = await stripHtml()
    expect(html).toMatch(/disabled aria-label="Профиль: гость"/)
    expect(html).not.toContain('aria-label="Действия участника гость"')
  })

  it('never offers the self row a profile or menu entry', async () => {
    const html = await stripHtml()
    // Alice carries the only enabled profile control; the account-less guest the disabled one; the
    // self row (rendered first, "Вы") carries none — no self DM or action is ever offered.
    expect(html.match(/aria-label="Профиль: /g)).toHaveLength(2)
    expect(html).not.toContain('Профиль: Вы')
    expect(html).not.toContain('aria-label="Действия участника Вы"')
  })

  it('preserves the strip presentation: roster summary, status icons and the self badge', async () => {
    const html = await stripHtml()
    expect(html).toContain('Участники')
    expect(html).toContain('в комнате')
    // The self row plus both participant rows keep their compact status icon.
    expect(html.match(/voice-person-state-icon/g)).toHaveLength(3)
    expect(html).toContain('voice-viewer-participant-you')
    expect(html).toContain('class="voice-viewer-participant-name"')
    expect(html).toContain('voice-viewer-participant-indicators')
  })
})