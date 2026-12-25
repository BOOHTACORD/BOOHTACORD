// Issue #965 U18 B packet 1: the closure inspection keeps the same authenticated single GET — the
// server ACL, the same-origin credentials, the no-store cache, the accept header and the caller's
// abort signal are untouched — but the answer is now the typed shared outcome of outcome.ts: a
// validated inspection or one honest failure kind. Raw server text, status details and malformed
// payloads never cross this boundary as user-facing messages; the request generation and the abort
// ownership stay with the Status leaf.
import { apiBaseUrl } from '../../config/runtime'
import { tracedFetch } from '../../telemetry/client_tracing'
import type { AdminTopologyRequest } from '../admin_topology_client'
import type { ClosureFailureKind, ClosureInspection, ClosureOutcome } from './outcome'

const PHASES = ['open', 'revoke_pending', 'room_empty', 'finalized'] as const
type Phase = (typeof PHASES)[number]

// The raw-data boundary: only a contract-shaped answer becomes an inspection, and only the
// contract's sfu_unavailable detail survives — anything else stays an unconfirmed server state.
function inspectionOf(value: unknown): ClosureInspection | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null
  const candidate = value as Record<string, unknown>
  if (!PHASES.includes(candidate.phase as Phase)) return null
  if (typeof candidate.admission_closed !== 'boolean') return null
  if (!Number.isSafeInteger(candidate.pending_revocations) || (candidate.pending_revocations as number) < 0) return null
  if (candidate.room_empty !== null && typeof candidate.room_empty !== 'boolean') return null
  if (typeof candidate.checked_at !== 'string') return null
  if (candidate.detail !== undefined && candidate.detail !== 'sfu_unavailable') return null
  const inspection: ClosureInspection = {
    phase: candidate.phase as Phase,
    admissionClosed: candidate.admission_closed as boolean,
    pendingRevocations: candidate.pending_revocations as number,
    roomEmpty: candidate.room_empty as boolean | null,
    checkedAt: candidate.checked_at as string,
  }
  if (candidate.detail === 'sfu_unavailable') inspection.detail = 'sfu_unavailable'
  return inspection
}

// A denial never invites a blind retry; a service, throttling or timeout failure only postpones the
// check; any other answer stays an unconfirmed state instead of an absence of closure.
function statusFailure(status: number): ClosureFailureKind {
  if (status === 401 || status === 403) return 'denied'
  if (status === 408 || status === 429 || status >= 500) return 'unavailable'
  return 'unconfirmed'
}

function transportFailure(cause: unknown): ClosureFailureKind {
  if (cause instanceof Error && cause.name === 'AbortError') return 'cancelled'
  if (cause instanceof Error && cause.name === 'TimeoutError') return 'timeout'
  return 'unreachable'
}

export async function inspectClosure(id: string, signal?: AbortSignal, request: AdminTopologyRequest = tracedFetch): Promise<ClosureOutcome> {
  let response: Response
  try {
    response = await request(`${apiBaseUrl}/admin/voice-channels/${encodeURIComponent(id)}/closure`, { credentials: 'same-origin', cache: 'no-store', signal, headers: { accept: 'application/json' } })
  } catch (cause) {
    return { ok: false, failure: transportFailure(cause) }
  }
  if (!response.ok) return { ok: false, failure: statusFailure(response.status) }
  let value: unknown
  try { value = await response.json() } catch { return { ok: false, failure: 'unconfirmed' } }
  const inspection = inspectionOf(value)
  return inspection ? { ok: true, inspection } : { ok: false, failure: 'unconfirmed' }
}