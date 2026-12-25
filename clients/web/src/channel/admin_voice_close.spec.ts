import { createSSRApp } from 'vue'
import { renderToString } from 'vue/server-renderer'
import { describe, expect, it } from 'vitest'

import AdminVoiceClose from './AdminVoiceClose.vue'

describe('administrator VOICE close control', () => {
  it('lists only VOICE channels, keeps the primary display plain and the ADR-005 evidence collapsed', async () => {
    const app = createSSRApp(AdminVoiceClose, { revision: 7, categories: [{
      id: 'cat-1', name: 'Игры', position: 0, channels: [
        { id: 'voice-1', name: 'Команда', kind: 'VOICE', position: 0, admissionClosed: false },
        { id: 'text-1', name: 'Общий', kind: 'TEXT', position: 1, admissionClosed: false },
      ],
    }] })
    const html = await renderToString(app)
    expect(html).toContain('Команда')
    expect(html).not.toContain('Общий')
    expect(html).toContain('Закрыть вход')
    expect(html).toContain('<dialog')
    expect(html).toContain('Отмена')
    // Issue #965 U18 B packet 2: the primary display is plain Russian and the technical SFU/lease
    // evidence (the ADR-005 limit) survives only inside the collapsed «Технические сведения»
    // disclosure — never as a primary line that can contradict the measured phase evidence.
    expect(html).toContain('Технические сведения')
    const [primary, ...rest] = html.split('<details')
    expect(primary).not.toContain('SFU')
    expect(primary).not.toContain('leases')
    expect(primary).not.toContain('media')
    expect(rest.join('<details')).toContain('SFU')
    expect(rest.join('<details')).toContain('leases')
  })
})
