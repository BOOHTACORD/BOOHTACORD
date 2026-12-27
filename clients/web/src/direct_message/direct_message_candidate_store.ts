import { defineStore } from 'pinia'
import { onScopeDispose, ref } from 'vue'
import { telemetrySession } from '../telemetry/action_scope/session'

import {
  DirectMessageCandidateRequestError,
  loadDirectMessageCandidates,
  openDirectMessage,
  type DirectMessageCandidate,
} from './direct_message_candidate_client'
import type { DirectMessageRequest } from './direct_message_client'

const unavailableParticipantMessage = 'Участник больше недоступен. Обновите список.'
const loadFailureMessage = 'Не удалось загрузить участников. Повторите попытку.'
const openFailureMessage = 'Не удалось открыть личный диалог. Повторите попытку.'

export const useDirectMessageCandidateStore = defineStore('direct-message-candidates', () => {
  const candidates = ref<DirectMessageCandidate[]>([])
  const nextAfter = ref<string | undefined>()
  const loading = ref(false)
  const opening = ref(false)
  const error = ref<string | null>(null)
  let sequence = 0

  async function load(after: string | undefined, replace: boolean, request?: DirectMessageRequest): Promise<void> {
    const requestSequence = ++sequence
    loading.value = true
    error.value = null
    try {
      const page = await loadDirectMessageCandidates(after, request)
      if (requestSequence !== sequence) return
      candidates.value = replace ? page.candidates : [...candidates.value, ...page.candidates.filter((item) => !candidates.value.some((current) => current.id === item.id))]
      nextAfter.value = page.nextAfter
    } catch {
      if (requestSequence === sequence) error.value = loadFailureMessage
    } finally {
      if (requestSequence === sequence) loading.value = false
    }
  }

  async function refresh(request?: DirectMessageRequest): Promise<void> { await load(undefined, true, request) }

  async function loadNext(request?: DirectMessageRequest): Promise<void> {
    if (!nextAfter.value || loading.value) return
    await load(nextAfter.value, false, request)
  }

  type Opening = { participantId: string; result: ReturnType<typeof openDirectMessage> }
  let pending: Opening | undefined
  let intent = 0

  async function open(
    participantId: string,
    request?: DirectMessageRequest,
    current: () => boolean = () => true,
  ): Promise<string | null> {
    const ticket = ++intent
    opening.value = true
    error.value = null
    try {
      // Serialize pair creation. Reuse an identical POST, discard superseded
      // choices and recheck the view before issuing a different POST.
      if (pending && pending.participantId !== participantId) {
        await pending.result.catch(() => undefined)
        if (ticket !== intent || !current()) return null
        pending = undefined
      }
      pending ??= { participantId, result: openDirectMessage(participantId, request) }
      const { id } = await pending.result
      return ticket === intent && current() ? id : null
    } catch (cause) {
      if (ticket !== intent || !current()) return null
      error.value = cause instanceof DirectMessageCandidateRequestError && cause.status === 404 && cause.code === 'NOT_FOUND'
        ? unavailableParticipantMessage : openFailureMessage
      return null
    } finally {
      if (ticket === intent) {
        pending = undefined
        opening.value = false
      }
    }
  }

  function reset() {
    intent++
    sequence++
    pending = undefined
    opening.value = loading.value = false
    error.value = null
    nextAfter.value = undefined
    candidates.value = []
  }
  const unsubscribe = telemetrySession.onReset(reset)
  onScopeDispose(() => {
    unsubscribe()
    reset()
  })

  return { candidates, error, loadNext, loading, nextAfter, open, opening, refresh }
})
