import { describe, expect, it } from 'vitest'
import { createSSRApp } from 'vue'
import { renderToString } from 'vue/server-renderer'
import { createPinia } from 'pinia'
import ChannelNavigation from './ChannelNavigation.vue'
import type { VoiceNavigationPresence } from './voice_navigation_presence'

/** The active voice-tree entries of the accepted participant menu (issue #963 U09 B, Web packet 6):
 * every account-carrying row gets a real profile trigger and a trailing menu trigger, while the
 * self row and the account-less (session-id fallback) row stay entry-free, mirroring roster/card. */
const presence: VoiceNavigationPresence = {
  channelId: 'voice-1',
  memberCount: 3,
  members: [
    { id: 'acc-a', accountId: 'acc-a', name: 'Alice', microphoneMuted: false, deafened: false, microphoneUnavailable: false, speaking: false, isSpeaking: false, screenSharing: false, self: false },
    { id: 'sid-guest', accountId: null, name: 'гость', microphoneMuted: false, deafened: false, microphoneUnavailable: false, speaking: false, isSpeaking: false, screenSharing: true, self: false },
    { id: 'acc-self', accountId: 'acc-self', name: 'Вы', microphoneMuted: false, deafened: false, microphoneUnavailable: false, speaking: false, isSpeaking: false, screenSharing: false, self: true },
  ],
}
const topology = { revision: 1, categories: [{ id: 'cat-1', name: 'Общение', position: 0, channels: [
  { id: 'voice-1', name: 'Команда', kind: 'VOICE' as const, position: 0, admissionClosed: false },
] }] }

async function treeHtml(): Promise<string> {
  return renderToString(createSSRApp(ChannelNavigation, {
    accountId: 'acc-self', activeVoiceChannelId: 'voice-1', selectedChannelId: 'voice-1',
    topology, voicePresence: presence,
  }).use(createPinia()))
}

describe('active voice-tree participant entries', () => {
  it('gives the account-carrying row a profile trigger and a trailing menu trigger', async () => {
    const html = await treeHtml()
    expect(html).toContain('aria-label="Профиль: Alice"')
    expect(html).toContain('data-testid="voice-tree-menu-trigger"')
    expect(html).toContain('aria-label="Действия участника Alice"')
    expect(html.match(/data-testid="voice-tree-menu-trigger"/g)).toHaveLength(1)
  })

  it('keeps the session-id fallback row entry-free with a disabled profile control', async () => {
    const html = await treeHtml()
    expect(html).toMatch(/disabled aria-label="Профиль: гость"/)
    expect(html).not.toContain('aria-label="Действия участника гость"')
  })

  it('never offers the self row a profile or menu entry', async () => {
    const html = await treeHtml()
    expect(html).not.toContain('Профиль: Вы')
    expect(html).not.toContain('aria-label="Действия участника Вы"')
  })

  it('preserves the row presentation: avatar, screen share and status stay on every row', async () => {
    const html = await treeHtml()
    expect(html).toContain('aria-label="Показывает экран"')
    expect(html.match(/class="voice-member-avatar"/g)).toHaveLength(3)
    expect(html.match(/class="voice-person-state"/g)).toHaveLength(3)
    expect(html).toContain('data-testid="voice-member-rows"')
  })
})