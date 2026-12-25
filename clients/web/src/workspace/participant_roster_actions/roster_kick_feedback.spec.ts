import { ref } from 'vue'
import { createSSRApp } from 'vue'
import { renderToString } from 'vue/server-renderer'
import { describe, expect, it } from 'vitest'
import RosterKickFeedback from './RosterKickFeedback.vue'
import type { CommandFailureFeedback } from '../../request_feedback'

const FAILURE: CommandFailureFeedback = { message: 'Не удалось отключить участника.', kind: 'rejected', retryable: true, blocked: false, requiresRecheck: false }

function feedbackHtml(overrides: { visible?: boolean; pending?: boolean; failure?: CommandFailureFeedback | null; checkVisible?: boolean; retryVisible?: boolean; recheck?: 'checking' | 'present' | 'absent' | 'unavailable' | null; status?: string | null } = {}): Promise<string> {
  return renderToString(createSSRApp(RosterKickFeedback, {
    visible: true, attemptName: 'Alice', pending: false, failure: null, checkVisible: false, retryVisible: false, recheck: null, status: null,
    focusTargets: { panel: ref<HTMLElement | null>(null), check: ref<HTMLElement | null>(null), retry: ref<HTMLElement | null>(null) },
    ...overrides,
  }))
}

describe('roster kick feedback view', () => {
  it('renders nothing while no attempt feedback is visible', async () => {
    const html = await feedbackHtml({ visible: false })
    expect(html).not.toContain('roster-kick-feedback')
  })
  it('names the exactly captured target and announces the pending attempt', async () => {
    const html = await feedbackHtml({ pending: true })
    expect(html).toContain('data-testid="roster-kick-target"')
    expect(html).toContain('Участник: Alice')
    expect(html).toContain('data-testid="roster-kick-pending"')
    expect(html).toContain('Отключаем участника Alice…')
    expect(html).toContain('aria-live="polite"')
  })
  it('keeps the settled failure an alert and offers only the allowed command', async () => {
    const html = await feedbackHtml({ failure: FAILURE, retryVisible: true })
    expect(html).toContain('role="alert"')
    expect(html).toContain(FAILURE.message)
    expect(html).toContain('Повторить отключение')
    expect(html).not.toContain('Проверить состояние')
  })
  it('offers the recheck command disabled while the state check is running', async () => {
    const html = await feedbackHtml({ failure: FAILURE, checkVisible: true, recheck: 'checking' })
    expect(html).toContain('Проверить состояние')
    expect(html).toMatch(/<button[^>]*disabled/)
    expect(html).not.toContain('Повторить отключение')
  })
  it('announces the recheck verdict and the owner status line', async () => {
    const html = await feedbackHtml({ recheck: 'present', status: 'Состояние проверено.' })
    expect(html).toContain('Участник по-прежнему в голосовом канале.')
    expect(html).toContain('data-testid="roster-kick-status"')
    expect(html).toContain('role="status"')
    expect(html).toContain('Состояние проверено.')
  })
})