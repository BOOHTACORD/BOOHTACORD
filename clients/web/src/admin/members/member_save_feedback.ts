import { computed, reactive, ref } from 'vue'
import { AdminDirectoryError, type AdminAccount } from '../../identity/admin_directory_client'
import { commandFailureFeedback } from '../../request_feedback'
import type { MemberDraft } from './conflict_state'
import { adminRequestMessage } from './admin_member_request_message'

// Issue #956 U15 B packet 2b-save: the save command's per-account feedback leaf, split from the
// owner file to stay inside the hard 120-line ratchet. The real PATCH contract answers a vanished
// target with 409 (REVISION_CONFLICT) and documents no 404, so a 404 is an off-contract target-
// specific denial; 401/403 keep the owner's exact denial strings; 409 keeps the server message
// behind the existing conflict review; 429/503 and other definite rejections go through the shared
// classifier with one deliberate retry; a lost response/timeout/other-5xx is an unconfirmed outcome
// that gates only its own account. Review correction: the unconfirmed gate is persisted for its
// origin account even when the origin is gone from the loaded page (it surfaces only while the
// origin is present), every admission captures the immutable attempted role/blocked/revision, a
// resolving read must match that captured attempt — never the mutable draft — and only a read
// initiated after the outcome settled may resolve a gate. Directory reads never touch these records
// except through this resolution, so a load failure or another account's command can never erase them.
export interface SaveCommandFeedback { message: string; kind: 'error' | 'status'; uncertain?: boolean }
export type SaveFailureAction = 'deny' | 'conflict' | 'gate' | 'message'
export interface SaveFailurePlan { action: SaveFailureAction; feedback: SaveCommandFeedback }

const SAVE_FALLBACK = 'Не удалось изменить аккаунт.'
const TARGET_MISSING = 'Участник не найден.'
const GATE_CONFIRMED = 'Изменения подтверждены сервером.'
const GATE_NOT_APPLIED = 'Изменения не применены. Повторите сохранение, если оно нужно.'

export function planSaveFailure(cause: unknown): SaveFailurePlan {
  const status = cause instanceof AdminDirectoryError ? cause.status : undefined
  if (status === 401 || status === 403) return { action: 'deny', feedback: { kind: 'error', message: adminRequestMessage(cause, SAVE_FALLBACK) } }
  if (status === 409) return { action: 'conflict', feedback: { kind: 'error', message: adminRequestMessage(cause, SAVE_FALLBACK) } }
  if (status === 404) return { action: 'deny', feedback: { kind: 'error', message: TARGET_MISSING } }
  const classified = commandFailureFeedback(cause, SAVE_FALLBACK)
  return classified.kind === 'uncertain'
    ? { action: 'gate', feedback: { kind: 'error', message: classified.message, uncertain: true } }
    : { action: 'message', feedback: { kind: 'error', message: classified.message } }
}

export interface SaveFailureContext {
  deny: (id: string) => void
  capture: (id: string) => void
  reload: () => Promise<boolean>
  present: () => boolean
  gate: (id: string, feedback: SaveCommandFeedback) => void
  settle: (id: string, feedback: SaveCommandFeedback) => void
}

// The owner keeps the admission gates, the conflict state, the directory read and the target
// presence; this leaf owns the failure decision. A lost response always gates its origin account
// through the gate handler — the unconfirmed record is persisted whether or not the origin is
// currently present — and surfaces only while the origin is present.
export async function applySaveFailure(id: string, cause: unknown, ctx: SaveFailureContext): Promise<void> {
  const plan = planSaveFailure(cause)
  if (plan.action === 'deny') { ctx.deny(id); if (ctx.present()) ctx.settle(id, plan.feedback); return }
  if (plan.action === 'conflict') { ctx.capture(id); await ctx.reload(); if (ctx.present()) ctx.settle(id, plan.feedback); return }
  if (plan.action === 'gate') { ctx.gate(id, plan.feedback); if (ctx.present()) ctx.settle(id, plan.feedback); return }
  if (ctx.present()) ctx.settle(id, plan.feedback)
}

export interface MemberSaveFeedbackDeps {
  drafts: Record<string, MemberDraft>
  saved: (id: string, account: AdminAccount) => void
  rebase: (id: string, account: AdminAccount) => void
}

export function createMemberSaveFeedback(deps: MemberSaveFeedbackDeps) {
  const records = reactive<Record<string, SaveCommandFeedback | null>>({})
  const lastID = ref('')
  const active = computed(() => records[lastID.value] ?? null)
  // Issue #956 U15 B packet 2b-save review: guards hold the pending outcomes awaiting a fresh
  // authoritative read; a guard's monotonic stamp fences reads started before the outcome settled,
  // and each admission's captured attempt (role/blocked/revision) is the immutable state a resolving
  // read must match — the mutable draft only ever survives resolution.
  const guards: Record<string, { stamp: number; uncertain?: SaveCommandFeedback }> = {}
  const attempts: Record<string, { role?: AdminAccount['role']; blocked?: boolean; revision: string }> = {}
  let generation = 0

  function begin(id: string, revision: string): void {
    const draft = deps.drafts[id]
    attempts[id] = { role: draft?.role, blocked: draft?.blocked, revision }
    records[id] = null; lastID.value = id
  }
  function guard(id: string, uncertain?: SaveCommandFeedback): void { guards[id] = { stamp: ++generation, uncertain } }
  function settle(id: string, feedback: SaveCommandFeedback): void { records[id] = feedback; lastID.value = id }

  // The load loop calls this only for accounts a successful read actually returned: a partial or
  // paginated read without the gated target never resolves anything. It returns true when the read
  // may clear the admission gate — no pending outcome, or a fresh resolution of it; a guard stamped
  // after the read started keeps the gate. An uncertain gate resolves attempt-aware (a proven
  // attempt confirms, an unproven one keeps the draft and advances only the revision), and a
  // post-success gate adopts the server record because the 200 confirmed the write.
  function resolve(id: string, account: AdminAccount, token: number): boolean {
    const gate = guards[id]
    if (!gate) {
      const record = records[id]
      if (record?.kind === 'error' && !record.uncertain) records[id] = null
      return true
    }
    if (gate.stamp > token) return false
    delete guards[id]
    if (gate.uncertain) {
      const attempt = attempts[id]
      const proven = Boolean(attempt && account.role === attempt.role && account.blocked === attempt.blocked)
      deps.rebase(id, account)
      records[id] = { kind: 'status', message: proven ? GATE_CONFIRMED : GATE_NOT_APPLIED }
    } else {
      deps.saved(id, account)
    }
    return true
  }

  return { active, begin, guard, settle, resolve, outcomeGeneration: () => generation }
}