import { getCurrentScope, onScopeDispose, reactive, ref } from 'vue'
import { tracedFetch } from '../../telemetry/client_tracing'
import { commandFailureFeedback, requestFailureMessage } from '../../request_feedback'
import { createMemberCategory, createMemberChannel, readTopologyCommand, TopologyMutationError, type CommandResult, type MutationRequest } from './member_topology_client'
import type { ChannelKind } from '../topology_client'

export type CreateKind = 'CATEGORY' | ChannelKind
export interface CreateAttempt { accountId: string; kind: CreateKind; categoryId: string; name: string; nonce: string }
export interface CreateGate { attempt: CreateAttempt; message: string; replayPermitted: boolean }
export interface TopologyCreateFeedbackDeps { changed: () => void; done: (message: string) => void; refreshPermissions: () => void; newNonce: () => string }

const FALLBACK = 'Не удалось изменить каналы.'
const CHECK_FALLBACK = 'Не удалось проверить результат команды.'
const ACCEPTED = 'Изменение принято. Обновляем каналы.'
const CONFIRMED = 'Изменение подтверждено сервером.'
const NOT_PROVEN = 'Результат команды сервером не подтверждён. Повторите проверку или явно повторите ту же команду — сервер выполнит её ровно один раз.'

// Issue #956 U15 B packet 3a. The backend commits each create's topology_command receipt in the same
// transaction as the resource under the topology lock, and GET /api/v1/topology-commands/{id} returns
// the actor's own receipt. The admitted attempt (actor/intent/nonce) is therefore the immutable unit a
// deliberate retry re-issues: a lost response is an explicitly unconfirmed outcome that gates only its
// own actor+intent; a proving receipt resolves the gate; a missing receipt never proves non-execution
// (the transaction may still be in flight); and a same-named resource in a refreshed topology is not
// proof — only the actor's own receipt is. A monotonic generation fence keeps a late outcome of a moved
// context from presenting into the new one, while the origin's gate still guards it. Disposal stops all
// gating and presentation.
//
// Packet 3a review. The owner captures the attempt and the fence before its first await, so a same-tick
// account switch cannot let the old activation dispatch into the new context; `sameIntent` re-checks the
// live actor+intent at dispatch. A deliberate same-command replay is permitted only after the actor's own
// receipt read has come back missing (`replayPermitted`): a failed or unauthorized check never unlocks
// it, and a 200 resolves the gate instead — there is no automatic replay and no new nonce.
export function createTopologyCreateFeedback(deps: TopologyCreateFeedbackDeps, request: MutationRequest = tracedFetch) {
  const error = ref('')
  const gates = reactive<Record<string, CreateGate>>({})
  const retained = new Map<string, CreateAttempt>()
  let generation = 0
  let alive = true
  if (getCurrentScope()) onScopeDispose(() => { alive = false })
  const key = (accountId: string, kind: CreateKind, categoryId: string, name: string): string => `${accountId}|${kind}|${categoryId}|${name}`
  const attemptKey = (attempt: CreateAttempt): string => key(attempt.accountId, attempt.kind, attempt.categoryId, attempt.name)
  function bump(): void { generation += 1; error.value = '' }
  function fence(): () => boolean { const epoch = generation; return () => alive && epoch === generation }
  function gateFor(accountId: string, kind: CreateKind, categoryId: string, name: string): CreateGate | undefined { return gates[key(accountId, kind, categoryId, name)] }
  function sameIntent(attempt: CreateAttempt, accountId: string, kind: CreateKind, categoryId: string, name: string): boolean { return attemptKey(attempt) === key(accountId, kind, categoryId, name) }
  function admit(accountId: string, kind: CreateKind, categoryId: string, name: string): CreateAttempt {
    const intent = key(accountId, kind, categoryId, name)
    const kept = retained.get(intent)
    if (kept) return kept
    const attempt: CreateAttempt = { accountId, kind, categoryId, name, nonce: deps.newNonce() }
    retained.set(intent, attempt)
    return attempt
  }
  async function run(attempt: CreateAttempt): Promise<void> {
    const intent = attemptKey(attempt); const epoch = generation; const current = (): boolean => alive && epoch === generation
    error.value = ''
    try {
      if (attempt.kind === 'CATEGORY') await createMemberCategory(attempt.name, attempt.nonce, request)
      else await createMemberChannel(attempt.categoryId, attempt.name, attempt.kind, attempt.nonce, request)
      const wasGate = Boolean(gates[intent])
      delete gates[intent]; retained.delete(intent)
      if (current()) { deps.done(wasGate ? CONFIRMED : ACCEPTED); deps.changed() }
    } catch (cause) {
      if (!alive) return
      const feedback = commandFailureFeedback(cause, FALLBACK)
      if (feedback.kind === 'uncertain') {
        gates[intent] = { attempt, message: feedback.message, replayPermitted: false }
        if (current()) error.value = feedback.message
        return
      }
      if (current()) {
        if (cause instanceof TopologyMutationError && cause.status === 403) deps.refreshPermissions()
        if (cause instanceof TopologyMutationError && cause.status === 409) deps.changed()
        error.value = feedback.message
      }
    }
  }
  async function check(attempt: CreateAttempt): Promise<void> {
    const intent = attemptKey(attempt); const epoch = generation; const current = (): boolean => alive && epoch === generation
    error.value = ''
    let receipt: CommandResult | null
    try {
      receipt = await readTopologyCommand(attempt.nonce, request)
    } catch (cause) {
      if (current()) error.value = requestFailureMessage(cause, CHECK_FALLBACK)
      return
    }
    if (receipt !== null) {
      delete gates[intent]; retained.delete(intent)
      if (current()) { deps.done(CONFIRMED); deps.changed() }
      return
    }
    // The completed missing-receipt read is a fact about the attempt, not a presentation: it unlocks
    // the deliberate replay even when the context moved, so a returning origin can replay its own command.
    const gate = gates[intent]
    if (gate) gate.replayPermitted = true
    if (current()) error.value = NOT_PROVEN
  }
  async function replay(attempt: CreateAttempt): Promise<void> {
    const gate = gates[attemptKey(attempt)]
    if (!gate?.replayPermitted) return
    return run(attempt)
  }
  return { error, gateFor, admit, run, check, replay, fence, sameIntent, bump }
}