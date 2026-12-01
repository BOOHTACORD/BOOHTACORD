import { telemetrySession, type SessionSnapshot } from '../../telemetry/action_scope/session'
import type { ActiveVoiceSession } from '../voice_session_types'

// Diagnostic context is a captured attempt resource, shared by API and SDK
// completion paths. A departed owner cannot clear its successor's context.
const endings = new WeakMap<ActiveVoiceSession, () => void>()
let currentAttempt: object | null = null

export function beginVoiceMediaAttempt() {
  const attempt = {}
  currentAttempt = attempt
  telemetrySession.beginMedia()
  let captured: SessionSnapshot = telemetrySession.snapshot()
  function current(): boolean {
    const value = telemetrySession.snapshot()
    // The first verified response may teach an initially unknown binding.
    // Account/deployment replacement still advances generation or changes a
    // known binding; an opaque attempt token also fences reused lease/flow identifiers.
    return currentAttempt === attempt && value.generation === captured.generation &&
      (captured.binding === null || value.binding === captured.binding) &&
      (captured.installation == null || value.installation === captured.installation) &&
      value.media === captured.media && value.mediaFlow === captured.mediaFlow &&
      value.leaseId === captured.leaseId
  }
  function end(): void {
    if (!current()) return
    telemetrySession.endMedia()
    currentAttempt = null
  }
  return {
    bindFlow(id: string): void {
      if (!current()) return
      telemetrySession.bindMediaFlow(id)
      captured = telemetrySession.snapshot()
    },
    bindLease(id: string): void {
      if (!current()) return
      telemetrySession.bindMediaLease(id)
      captured = telemetrySession.snapshot()
    },
    adopt(session: ActiveVoiceSession): void { endings.set(session, end) },
    end,
  }
}

export function endVoiceMedia(session: ActiveVoiceSession): void {
  const end = endings.get(session)
  endings.delete(session)
  end?.()
}
