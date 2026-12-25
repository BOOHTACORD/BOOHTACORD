import { describe, expect, it } from 'vitest'
import { createSSRApp } from 'vue'
import { renderToString } from 'vue/server-renderer'
import { createPinia } from 'pinia'
import VoiceParticipantVolumes from './VoiceParticipantVolumes.vue'

/** The participant-card entries of the accepted participant menu (issue #963 U09 B, Web packet 5):
 * every account-carrying card gets a real profile trigger and a trailing menu trigger, while the
 * self card and the account-less card stay entry-free (or disabled) exactly like the roster rows. */
async function cardHtml(): Promise<string> {
  return renderToString(createSSRApp(VoiceParticipantVolumes, {
    error: null,
    participants: [
      { accountId: 'acc-a', id: 'sid-a', name: 'Alice', microphoneMuted: false, deafened: false, speaking: false, volume: 100 },
      { accountId: null, id: 'guest', name: 'гость', microphoneMuted: false, deafened: false, speaking: false, volume: 100 },
    ],
    screenStreams: [],
    selectedScreenStreamId: null,
    selfAccountId: 'acc-self',
    selfName: 'Вы',
    selfDeafened: false,
    selfMicrophoneMuted: false,
    selfMicrophoneUnavailable: false,
    selfSpeaking: false,
  }).use(createPinia()))
}

describe('voice participant card menu entries', () => {
  it('gives every account-carrying card a profile trigger and a trailing menu trigger', async () => {
    const html = await cardHtml()
    expect(html).toContain('aria-label="Профиль: Alice"')
    expect(html).toContain('data-testid="participant-card-menu-trigger"')
    expect(html).toContain('aria-label="Действия участника Alice"')
    expect(html.match(/data-testid="participant-card-menu-trigger"/g)).toHaveLength(1)
  })

  it('keeps the account-less card entry-free with the profile control disabled and no menu trigger', async () => {
    const html = await cardHtml()
    expect(html).toMatch(/disabled aria-label="Профиль: гость"/)
    expect(html).not.toContain('aria-label="Действия участника гость"')
  })

  it('never offers the self card a profile or menu entry', async () => {
    const html = await cardHtml()
    // Alice and the account-less guest carry the two profile controls; the self card carries none.
    expect(html.match(/aria-label="Профиль: /g)).toHaveLength(2)
    expect(html).not.toContain('Профиль: Вы')
    expect(html).not.toContain('aria-label="Действия участника Вы"')
  })

  it('keeps the native card volume disclosure on every card, eligible ones included', async () => {
    const html = await cardHtml()
    // The redundant-volume removal stays conditional: the existing U17 checks pin this disclosure,
    // so the card keeps it while the menu's own volume group is the packet-5 replacement path.
    expect(html).toContain('aria-label="Настройки громкости Alice"')
    expect(html).toContain('aria-label="Настройки громкости гость"')
    expect(html.match(/type="range"/g)).toHaveLength(2)
  })
})