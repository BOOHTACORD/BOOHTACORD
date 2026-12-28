import { onBeforeUnmount, watch, type Ref } from 'vue'
import { telemetrySession } from '../telemetry/action_scope/session'
import { useDirectMessageCandidateStore } from '../direct_message/direct_message_candidate_store'
import type { useDirectMessageStore } from '../direct_message/direct_message_store'

export function useDirectNavigation(
  activePanel: Ref<string>,
  sidebarSection: Ref<'channels' | 'messages'>,
  directMessageStore: ReturnType<typeof useDirectMessageStore>,
  closeDrawersForNavigation: () => void,
  selectDirectMessage: (id: string) => void,
) {
  const directMessageCandidateStore = useDirectMessageCandidateStore()
  let navigationRevision = 0
  let active = true
  onBeforeUnmount(() => { active = false })

  function invalidateNavigation() {
    directMessageStore.memberOpenError = null
    navigationRevision++
  }

  // Tab selection and history restoration can change the view directly.
  watch([activePanel, sidebarSection], invalidateNavigation, { flush: 'sync' })

  function beginNavigation() {
    invalidateNavigation()
    const revision = navigationRevision
    const session = telemetrySession.snapshot().generation
    return () => active && revision === navigationRevision && session === telemetrySession.snapshot().generation
  }

  async function openSupport(): Promise<void> {
    activePanel.value = 'none'
    sidebarSection.value = 'messages'
    const current = beginNavigation()
    const id = await directMessageStore.openSupport()
    if (current() && id) selectDirectMessage(id)
  }

  async function selectOpenedDirectMessage(id: string): Promise<void> {
    const current = beginNavigation()
    await directMessageStore.refreshNavigation(undefined, 'sidebar')
    if (current() && !directMessageStore.navigationError) selectDirectMessage(id)
  }

  async function openDirectMessageFromMember(userID: string): Promise<void> {
    closeDrawersForNavigation()
    activePanel.value = 'none'
    sidebarSection.value = 'messages'
    const current = beginNavigation()
    const directMessageID = await directMessageCandidateStore.open(userID, undefined, current)
    if (!current()) return
    if (directMessageID) await selectOpenedDirectMessage(directMessageID)
    else directMessageStore.memberOpenError = directMessageCandidateStore.error ?? 'Не удалось открыть личное сообщение.'
  }

  return { invalidateNavigation, openSupport, openDirectMessageFromMember, selectOpenedDirectMessage }
}
