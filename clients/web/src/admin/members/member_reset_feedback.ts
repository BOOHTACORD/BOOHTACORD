import { computed, reactive, ref } from 'vue'
import { AdminDirectoryError } from '../../identity/admin_directory_client'
import { commandFailureFeedback } from '../../request_feedback'
import { adminRequestMessage } from './admin_member_request_message'

// Issue #956 U15 B packet 2b-reset: the reset command's per-account feedback leaf, split from the
// owner file to stay inside the hard 120-line ratchet. POST /admin/password-reset-links discloses
// the URL once (the sole disclosure of the opaque secret, in the fragment) and documents no
// read-back, no 404 and no 409 (a vanished account answers 500; 401/403 originate from the session
// middleware), so: 401/403 keep the owner's exact denial strings; a received 409 keeps the server
// message as the server truth; 429/503 are definite retryable rejections; a lost response, timeout
// or other-5xx is an unconfirmed outcome persisted as a per-account gate that no directory read can
// resolve — the only recovery is the explicit confirmation in the feedback slot, and a fresh
// admitted attempt supersedes the gate. The server never rotates prior links (each creation inserts
// an independent row), so the confirmation discloses that a new creation issues an additional
// independent link and the uncertain one may stay valid until used or expiry — never a replacement.
export interface ResetCommandFeedback { message: string; kind: 'error' | 'status'; uncertain?: boolean }
export type ResetFailureAction = 'deny' | 'message' | 'gate'
export interface ResetFailurePlan { action: ResetFailureAction; feedback: ResetCommandFeedback }

const RESET_FALLBACK = 'Не удалось создать ссылку восстановления.'
// Issue #956 U15 B packet 2b-reset-review: the unconfirmed wording must be truthful about the
// verified contract — there is no read-back, so the outcome cannot be rechecked; the earlier link
// was disclosed once and may still be valid; a fresh creation is an additional independent link,
// never a replacement. The old «Проверьте состояние перед повтором» implied a state check that the
// API cannot offer, so it is replaced by the three provable facts.
const RESET_UNCONFIRMED = 'Не удалось подтвердить результат действия. Ссылка могла быть создана и может оставаться действующей, но проверить это невозможно. Новое действие создаст ещё одну независимую ссылку, не отменяя прежнюю.'

export function planResetFailure(cause: unknown): ResetFailurePlan {
  const status = cause instanceof AdminDirectoryError ? cause.status : undefined
  if (status === 401 || status === 403) return { action: 'deny', feedback: { kind: 'error', message: adminRequestMessage(cause, RESET_FALLBACK) } }
  if (status === 409) return { action: 'message', feedback: { kind: 'error', message: adminRequestMessage(cause, RESET_FALLBACK) } }
  const classified = commandFailureFeedback(cause, RESET_FALLBACK)
  return classified.kind === 'uncertain'
    ? { action: 'gate', feedback: { kind: 'error', message: RESET_UNCONFIRMED, uncertain: true } }
    : { action: 'message', feedback: { kind: 'error', message: classified.message } }
}

export interface ResetFailureContext {
  deny: (id: string) => void
  clear: (id: string) => void
  present: () => boolean
  gate: (id: string, feedback: ResetCommandFeedback) => void
  settle: (id: string, feedback: ResetCommandFeedback) => void
}

// The owner keeps the admission gates, the command state and the target presence; this leaf owns the
// failure decision. A lost response always persists its gate for its origin account — no read can
// resolve it — and surfaces only while the origin is present. A definite outcome clears the gate:
// the server's answer supersedes the uncertainty.
export async function applyResetFailure(id: string, cause: unknown, ctx: ResetFailureContext): Promise<void> {
  const plan = planResetFailure(cause)
  if (plan.action === 'deny') { ctx.deny(id); ctx.clear(id); if (ctx.present()) ctx.settle(id, plan.feedback); return }
  if (plan.action === 'gate') { ctx.gate(id, plan.feedback); if (ctx.present()) ctx.settle(id, plan.feedback); return }
  ctx.clear(id); if (ctx.present()) ctx.settle(id, plan.feedback)
}

export function createMemberResetFeedback() {
  const records = reactive<Record<string, ResetCommandFeedback | null>>({})
  const lastID = ref('')
  const active = computed(() => records[lastID.value] ?? null)
  // The gate holds an unconfirmed outcome awaiting an explicitly confirmed fresh attempt; a
  // directory read never resolves it (no authoritative read-back exists) — remember only re-surfaces
  // a returning guarded origin, and begin (admitted only through the confirmed recovery control)
  // supersedes it. Issue #956 U15 B packet 2b-reset-review: guards are reactive and warnedIDs exposes
  // every gated account as its own target, so the owner can render one explicitly-labelled recovery
  // control per gated account — a single activeID slot collapses two gates into one and a read can
  // then strand the first account, unreachable.
  const guards = reactive<Record<string, ResetCommandFeedback>>({})
  const warnedIDs = computed(() => Object.keys(guards))

  function begin(id: string): void { delete guards[id]; records[id] = null; lastID.value = id }
  function guard(id: string, feedback: ResetCommandFeedback): void { guards[id] = feedback }
  function settle(id: string, feedback: ResetCommandFeedback): void { records[id] = feedback; lastID.value = id }
  function clear(id: string): void { delete guards[id] }
  function blocked(id: string): boolean { return Boolean(guards[id]) }
  // The load loop calls this only for accounts a successful read actually returned: a persisted
  // gate re-surfaces with its recovery control instead of leaving the blocked row unexplained.
  function remember(id: string): void { const gate = guards[id]; if (gate) { records[id] = gate; lastID.value = id } }

  return { active, activeID: lastID, warnedIDs, begin, blocked, remember, guard, settle, clear }
}