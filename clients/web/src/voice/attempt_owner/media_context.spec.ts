import { beforeEach, expect, it } from 'vitest'
import { telemetrySession } from '../../telemetry/action_scope/session'
import type { ActiveVoiceSession } from '../voice_session_types'
import { beginVoiceMediaAttempt, endVoiceMedia } from './media_context'

beforeEach(() => telemetrySession.reset())

it('an old ending cannot clear a successor that reuses lease and flow correlation', () => {
  const lease = '22222222-2222-4222-8222-222222222222'
  const flow = 'a'.repeat(32)
  const oldSession = {} as ActiveVoiceSession
  const successor = {} as ActiveVoiceSession
  const old = beginVoiceMediaAttempt()
  old.bindFlow(flow)
  old.bindLease(lease)
  old.adopt(oldSession)
  const next = beginVoiceMediaAttempt()
  next.bindFlow(flow)
  next.bindLease(lease)
  next.adopt(successor)
  const expected = telemetrySession.snapshot()
  expect(expected.leaseId).toBe(lease)
  endVoiceMedia(oldSession)
  expect(telemetrySession.snapshot()).toEqual(expected)
  endVoiceMedia(successor)
  expect(telemetrySession.snapshot().media).toBeNull()
  expect(telemetrySession.snapshot().leaseId).toBeNull()
  endVoiceMedia(successor)
  expect(telemetrySession.snapshot().media).toBeNull()
})
