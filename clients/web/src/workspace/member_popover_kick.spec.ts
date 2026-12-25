import { describe, expect, it } from 'vitest'

import type { CommandFailureFeedback } from '../request_feedback'
import { kickAttemptAllowed, kickCheckVisible, kickRecheckMessage, kickRetryVisible, kickRosterVerdict, sameKickContext } from './member_popover_kick'

describe('member kick command context', () => {
  it('treats account, room and session identity as the attempt scope', () => {
    const base = { account: 'qa-self', channel: 'qa-voice', session: 'qa-session-1' }
    expect(sameKickContext(base, { ...base })).toBe(true)
    expect(sameKickContext(base, { ...base, account: undefined })).toBe(false)
    expect(sameKickContext(base, { ...base, channel: 'qa-voice-2' })).toBe(false)
    expect(sameKickContext(base, { ...base, session: null })).toBe(false)
  })

  it('reports recheck outcomes truthfully without claiming a physical disconnect', () => {
    expect(kickRecheckMessage('checking')).toBe('Проверяем состояние голосового канала…')
    expect(kickRecheckMessage('present')).toBe('Участник по-прежнему в голосовом канале.')
    expect(kickRecheckMessage('absent')).toBe('Участник не найден в текущем голосовом канале.')
    expect(kickRecheckMessage('unavailable')).toBe('Не удалось проверить состояние голосового канала.')
  })
})

describe('member kick attempt gate', () => {
  const context = { account: 'qa-self', channel: 'qa-voice', session: 'qa-session-1' }
  const conflict: CommandFailureFeedback = { message: 'Данные изменились.', kind: 'rejected', retryable: true, blocked: false, requiresRecheck: true }
  const throttled: CommandFailureFeedback = { message: 'Слишком много запросов.', kind: 'rejected', retryable: true, blocked: false, requiresRecheck: false }

  it('blocks every activation path while actor, room or session identity is missing', () => {
    expect(kickAttemptAllowed({ ...context, account: undefined }, null, null)).toBe(false)
    expect(kickAttemptAllowed({ ...context, channel: null }, null, null)).toBe(false)
    expect(kickAttemptAllowed({ ...context, session: null }, null, null)).toBe(false)
    expect(kickAttemptAllowed({ ...context, session: '' }, null, null)).toBe(false)
  })

  it('blocks a recheck-gated failure until the snapshot proves the target present', () => {
    expect(kickAttemptAllowed(context, conflict, null)).toBe(false)
    expect(kickAttemptAllowed(context, conflict, 'checking')).toBe(false)
    expect(kickAttemptAllowed(context, conflict, 'absent')).toBe(false)
    expect(kickAttemptAllowed(context, conflict, 'unavailable')).toBe(false)
    expect(kickAttemptAllowed(context, conflict, 'present')).toBe(true)
  })

  it('keeps a direct deliberate retry for definite non-conflict rejections and a clean state', () => {
    expect(kickAttemptAllowed(context, throttled, null)).toBe(true)
    expect(kickAttemptAllowed(context, null, null)).toBe(true)
  })
})

describe('member kick roster verdict', () => {
  const room = { channelId: 'qa-voice', participants: [{ accountId: 'qa-owner', displayName: 'owner', screenSharing: false, microphoneMuted: false, deafened: false }] }

  it('reads presence only from the room the snapshot returned', () => {
    expect(kickRosterVerdict([room], 'qa-voice', 'qa-owner')).toBe('present')
    expect(kickRosterVerdict([room], 'qa-voice', 'qa-other')).toBe('absent')
  })

  it('treats a room the snapshot did not return as unavailable, never absent', () => {
    expect(kickRosterVerdict([], 'qa-voice', 'qa-owner')).toBe('unavailable')
    expect(kickRosterVerdict([room], 'qa-voice-2', 'qa-owner')).toBe('unavailable')
    expect(kickRosterVerdict([room], null, 'qa-owner')).toBe('unavailable')
  })
})

describe('kick failure recovery controls', () => {
  const conflict: CommandFailureFeedback = { message: 'Данные изменились.', kind: 'rejected', retryable: true, blocked: false, requiresRecheck: true }
  const uncertain: CommandFailureFeedback = { message: 'Не удалось подтвердить результат действия.', kind: 'uncertain', retryable: false, blocked: false, requiresRecheck: true }
  const throttled: CommandFailureFeedback = { message: 'Слишком много запросов.', kind: 'rejected', retryable: true, blocked: false, requiresRecheck: false }
  const denied: CommandFailureFeedback = { message: 'Нет доступа к этому действию.', kind: 'rejected', retryable: false, blocked: true, requiresRecheck: false }

  it('offers the state check only while an unconfirmed or conflicting outcome awaits proof', () => {
    expect(kickCheckVisible(conflict, null)).toBe(true)
    expect(kickCheckVisible(uncertain, null)).toBe(true)
    expect(kickCheckVisible(uncertain, 'checking')).toBe(true)
    expect(kickCheckVisible(uncertain, 'unavailable')).toBe(true)
    expect(kickCheckVisible(conflict, 'present')).toBe(false)
    expect(kickCheckVisible(conflict, 'absent')).toBe(false)
    expect(kickCheckVisible(throttled, null)).toBe(false)
    expect(kickCheckVisible(denied, null)).toBe(false)
    expect(kickCheckVisible(null, null)).toBe(false)
  })

  it('offers a deliberate retry only for definite non-conflict rejections or a proven-present target', () => {
    expect(kickRetryVisible(throttled, null)).toBe(true)
    expect(kickRetryVisible(throttled, 'present')).toBe(true)
    expect(kickRetryVisible(conflict, 'present')).toBe(true)
    expect(kickRetryVisible(conflict, null)).toBe(false)
    expect(kickRetryVisible(conflict, 'checking')).toBe(false)
    expect(kickRetryVisible(uncertain, 'absent')).toBe(false)
    expect(kickRetryVisible(denied, null)).toBe(false)
    expect(kickRetryVisible(null, 'present')).toBe(false)
  })
})