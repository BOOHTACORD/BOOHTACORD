import { getCurrentScope, onScopeDispose, reactive, ref } from 'vue'
import { tracedFetch } from '../../telemetry/client_tracing'
import { commandFailureFeedback, requestFailureMessage } from '../../request_feedback'
import { archiveText, closeVoice, deleteCategory, readTopologyCommand, TopologyMutationError, type CommandResult, type MutationRequest } from './member_topology_client'
import type { ChannelKind } from '../topology_client'

export type RemoveKind = 'CATEGORY' | ChannelKind
export interface RemoveAttempt { accountId: string; kind: RemoveKind; targetId: string; targetName: string; nonce: string }
export interface RemoveGate { attempt: RemoveAttempt; message: string; replayPermitted: boolean }
export interface TopologyRemoveFeedbackDeps { changed: () => void; done: (message: string) => void; refreshPermissions: () => void; newNonce: () => string }

const FALLBACK = 'Не удалось изменить каналы.'
const CHECK_FALLBACK = 'Не удалось проверить результат команды.'
const CONFIRMED = 'Изменение подтверждено сервером.'
const NOT_PROVEN = 'Результат команды сервером не подтверждён. Повторите проверку или явно повторите ту же команду — сервер выполнит её ровно один раз.'
const SUCCESS: Record<RemoveKind, string> = { CATEGORY: 'Изменение выполнено.', TEXT: 'Изменение выполнено.', VOICE: 'Закрытие голосового канала принято.' }

export function removePrompt(kind: RemoveKind): { label: string; outcome: string } {
  return kind === 'CATEGORY' ? { label: 'Удалить', outcome: 'Пустой раздел будет удалён.' } : kind === 'TEXT' ? { label: 'Архивировать', outcome: 'Канал скроется из списка, а история сообщений сохранится.' } : { label: 'Закрыть', outcome: 'Вход в голосовой канал закрывается; отзыв media-доступа в SFU может занять время.' }
}

// Issue #956 U15 B packet 3b. The destructive family (empty category delete, text archive, voice
// close) commits each command's topology_command receipt in the same transaction as the resource
// under the topology lock, and GET /api/v1/topology-commands/{id} returns the actor's own receipt,
// so the admitted attempt (actor/target/nonce) is the immutable unit a deliberate retry re-issues:
// a lost response is an explicitly unconfirmed outcome gating only its own account+target; a
// proving receipt must match actor/nonce/target, while a missing receipt never proves
// non-execution (the transaction may still be in flight) and unlocks the same-nonce replay — safe
// because receipt+resource commit is atomic. The OpenAPI documents no 404 for these mutations (a
// vanished target answers 409), so an off-contract 404 is a target-specific denial. A monotonic
// generation fence keeps a late outcome of a moved context out of the new context while the
// origin's gate still guards it; disposal stops all gating and presentation. The voice success
// stays within the 202 CLOSING contract and never promises a physical SFU disconnect.
export function createTopologyRemoveFeedback(deps: TopologyRemoveFeedbackDeps, request: MutationRequest = tracedFetch) {
  const error = ref('')
  const gates = reactive<Record<string, RemoveGate>>({})
  const retained = new Map<string, RemoveAttempt>()
  let generation = 0
  let alive = true
  if (getCurrentScope()) onScopeDispose(() => { alive = false })
  const key = (accountId: string, kind: RemoveKind, targetId: string): string => `${accountId}|${kind}|${targetId}`
  const resourceType = (kind: RemoveKind): CommandResult['resourceType'] => kind === 'CATEGORY' ? 'CATEGORY' : kind === 'TEXT' ? 'TEXT_CHANNEL' : 'VOICE_CHANNEL'
  function bump(): void { generation += 1; error.value = '' }
  function gateFor(accountId: string, kind: RemoveKind, targetId: string): RemoveGate | undefined { return gates[key(accountId, kind, targetId)] }
  function gatesFor(accountId: string): RemoveGate[] { return Object.values(gates).filter((gate) => gate.attempt.accountId === accountId) }
  function admit(accountId: string, kind: RemoveKind, targetId: string, targetName: string): RemoveAttempt {
    const intent = key(accountId, kind, targetId)
    const kept = retained.get(intent)
    if (kept) return kept
    const attempt: RemoveAttempt = { accountId, kind, targetId, targetName, nonce: deps.newNonce() }
    retained.set(intent, attempt)
    return attempt
  }
  async function run(attempt: RemoveAttempt, revision: number): Promise<void> {
    const intent = key(attempt.accountId, attempt.kind, attempt.targetId); const epoch = generation; const current = (): boolean => alive && epoch === generation
    error.value = ''
    try {
      if (attempt.kind === 'CATEGORY') await deleteCategory(attempt.targetId, revision, attempt.nonce, request)
      else if (attempt.kind === 'TEXT') await archiveText(attempt.targetId, revision, attempt.nonce, request)
      else await closeVoice(attempt.targetId, revision, attempt.nonce, request)
      const wasGate = Boolean(gates[intent])
      delete gates[intent]; retained.delete(intent)
      if (current()) { deps.done(wasGate ? CONFIRMED : SUCCESS[attempt.kind]); deps.changed() }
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
        error.value = cause instanceof TopologyMutationError && cause.status === 404 ? (attempt.kind === 'CATEGORY' ? 'Раздел не найден.' : 'Канал не найден.') : feedback.message
      }
    }
  }
  async function check(attempt: RemoveAttempt): Promise<void> {
    const intent = key(attempt.accountId, attempt.kind, attempt.targetId); const epoch = generation; const current = (): boolean => alive && epoch === generation
    error.value = ''
    let receipt: CommandResult | null
    try {
      receipt = await readTopologyCommand(attempt.nonce, request)
    } catch (cause) {
      if (current()) error.value = requestFailureMessage(cause, CHECK_FALLBACK)
      return
    }
    if (receipt !== null) {
      if (receipt.clientRequestId !== attempt.nonce || receipt.resourceId !== attempt.targetId || receipt.resourceType !== resourceType(attempt.kind)) {
        if (current()) error.value = NOT_PROVEN
        return
      }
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
  async function replay(attempt: RemoveAttempt, revision: number): Promise<void> {
    if (!gates[key(attempt.accountId, attempt.kind, attempt.targetId)]?.replayPermitted) return
    return run(attempt, revision)
  }
  return { error, gateFor, gatesFor, admit, run, check, replay, bump }
}