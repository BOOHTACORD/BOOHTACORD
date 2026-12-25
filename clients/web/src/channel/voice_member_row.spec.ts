import { describe, expect, it } from 'vitest'
import { createSSRApp, h } from 'vue'
import { renderToString } from 'vue/server-renderer'
import { createPinia } from 'pinia'
import VoiceMemberRow from './VoiceMemberRow.vue'
import type { VoiceNavigationMember } from './voice_navigation_presence'

/** Focused contract of the U09 voice-tree row leaf (issue #963 U09 B, Web packet 6 split): the row
 * owns the entry guards and the presentation, rendered as the `<li>` itself so the navigation keeps
 * the exact DOM ancestry. The end-to-end behaviour stays in the voice_tree browser specs and the
 * navigation-level voice_tree_entries SSR spec; these cases mirror their contract at the leaf level. */
const alice: VoiceNavigationMember = { id: 'acc-a', accountId: 'acc-a', name: 'Alice', microphoneMuted: false, deafened: false, microphoneUnavailable: false, speaking: false, isSpeaking: false, screenSharing: false, self: false }
const guest: VoiceNavigationMember = { id: 'sid-guest', accountId: null, name: 'гость', microphoneMuted: false, deafened: false, microphoneUnavailable: false, speaking: false, isSpeaking: false, screenSharing: true, self: false }
const self: VoiceNavigationMember = { id: 'acc-self', accountId: 'acc-self', name: 'Вы', microphoneMuted: false, deafened: false, microphoneUnavailable: false, speaking: true, isSpeaking: true, screenSharing: false, self: true }

async function rowHtml(member: VoiceNavigationMember): Promise<string> {
  return renderToString(createSSRApp(VoiceMemberRow, { member }).use(createPinia()))
}
async function rowsHtml(members: VoiceNavigationMember[]): Promise<string> {
  return renderToString(createSSRApp({ render: () => h('ul', members.map((member) => h(VoiceMemberRow, { member }))) }).use(createPinia()))
}

describe('U09 voice-tree row leaf', () => {
  it('gives the account-carrying row a real profile trigger and a trailing menu trigger', async () => {
    const html = await rowHtml(alice)
    expect(html).toContain('aria-label="Профиль: Alice"')
    expect(html).toContain('data-testid="voice-tree-menu-trigger"')
    expect(html).toContain('aria-label="Действия участника Alice"')
    expect(html.match(/data-testid="voice-tree-menu-trigger"/g)).toHaveLength(1)
  })

  it('keeps the session-id fallback row entry-free with a disabled profile control', async () => {
    const html = await rowHtml(guest)
    expect(html).toMatch(/disabled aria-label="Профиль: гость"/)
    expect(html).not.toContain('aria-label="Действия участника гость"')
  })

  it('never offers the self row a profile or menu entry', async () => {
    const html = await rowHtml(self)
    expect(html).not.toContain('Профиль: Вы')
    expect(html).not.toContain('aria-label="Действия участника Вы"')
    expect(html).toContain('<span class="voice-member-name">Вы</span>')
  })

  it('preserves the row presentation: avatar, screen share and status on every row', async () => {
    const html = await rowsHtml([alice, guest, self])
    expect(html.match(/class="voice-member-avatar"/g)).toHaveLength(3)
    expect(html.match(/class="voice-person-state[" ]/g)).toHaveLength(3)
    expect(html).toContain('aria-label="Показывает экран"')
    expect(html).toContain('class="voice-member-row is-speaking"')
  })

  it('renders the row itself as the single li root, so the navigation keeps the exact DOM ancestry', async () => {
    const html = await rowHtml(alice)
    expect(html.startsWith('<li class="voice-member-row"')).toBe(true)
    expect(html.endsWith('</li>')).toBe(true)
    const rows = await rowsHtml([alice, guest, self])
    expect(rows.match(/<li class="voice-member-row[" ]/g)).toHaveLength(3)
  })
})