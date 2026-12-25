import { computed, nextTick, ref, type Ref } from 'vue'
import { type PasswordResetLink } from '../../identity/admin_directory_client'
import { copyAdminResetLink } from './admin_reset_link_copy'
import { restoreAdminSaveFocus } from './admin_member_save_focus'

// The members owner's synchronous per-account admission gates, the reset command's state and the directory refresh command.
// saveInFlight and resetInFlight are the admission authority and the render authority: a same-tick
// repeat never re-issues a held command, and one account's start or finish never flips another's
// busy or disabled truth. One result dialog owns one generated link, so a held reset also gates
// competing reset creation across accounts; saves stay independent. The legacy shared busyID keeps
// serving the Comparison leaf and is claimed and released per admitted command.
export function createMemberCommandState(feedback: { status: Ref<string | null>; error: Ref<string | null> }) {
  const savePendingMessage = 'Сохраняем изменения участника…'
  const saveInFlight = ref<Record<string, boolean>>({})
  const resetInFlight = ref<Record<string, boolean>>({})
  const refreshInFlight = ref(false)
  const deniedIDs = ref<Record<string, boolean>>({})
  const busyID = ref('')
  const resetPending = ref('')
  const resetLink = ref<(PasswordResetLink & { login: string }) | null>(null)
  const resetTrigger = ref<HTMLButtonElement | null>(null)
  const resetResult = ref<HTMLElement | null>(null)

  const anyResetInFlight = computed(() => Object.values(resetInFlight.value).some(Boolean))
  const pendingAnnouncement = computed(() => (Object.values(saveInFlight.value).some(Boolean) ? savePendingMessage : resetPending.value))
  const saveBusy = (accountID: string): boolean => Boolean(saveInFlight.value[accountID])
  const resetBusy = (accountID: string): boolean => Boolean(resetInFlight.value[accountID])

  function beginSave(accountID: string): boolean {
    if (saveInFlight.value[accountID] || resetInFlight.value[accountID]) return false
    saveInFlight.value[accountID] = true
    busyID.value = accountID
    return true
  }

  function finishSave(accountID: string): void {
    if (busyID.value === accountID) busyID.value = ''
    saveInFlight.value[accountID] = false
  }

  function beginReset(accountID: string, trigger: HTMLButtonElement): boolean {
    if (saveInFlight.value[accountID] || anyResetInFlight.value) return false
    resetInFlight.value[accountID] = true
    busyID.value = accountID
    resetLink.value = null
    resetTrigger.value = trigger
    resetPending.value = 'Создаём ссылку восстановления…'
    return true
  }

  function finishReset(accountID: string): void {
    if (busyID.value === accountID) busyID.value = ''
    resetInFlight.value[accountID] = false
    resetPending.value = ''
  }

  // The explicit directory refresh keeps its own synchronous admission gate beside the owner's
  // loading flag: loading covers every internal read (initial mount, post-save reload, conflict
  // re-read, cursor page), and a blanket guard there would suppress the mandatory post-mutation
  // refresh. The busy identity survives overlapping internal reads until this command's own
  // finally; the focus return mirrors save/createReset when the disabled gate dropped the focus.
  async function refreshCommand(load: () => Promise<boolean>, event: MouseEvent): Promise<void> {
    if (refreshInFlight.value) return
    refreshInFlight.value = true
    const trigger = event.currentTarget as HTMLButtonElement
    const wasFocused = document.activeElement === trigger
    try { await load() } finally { refreshInFlight.value = false; await nextTick(); restoreAdminSaveFocus(trigger, wasFocused, document.activeElement, document.body) }
  }

  function deny(accountID: string): void {
    deniedIDs.value[accountID] = true
  }

  function closeReset(): void {
    resetLink.value = null
    void nextTick(() => resetTrigger.value?.isConnected && resetTrigger.value.focus())
  }

  async function copyResetLink(): Promise<void> {
    if (!resetLink.value) return
    await copyAdminResetLink(resetLink.value.url, (url) => navigator.clipboard.writeText(url), feedback.status, feedback.error)
  }

  return {
    saveInFlight,
    resetInFlight,
    refreshInFlight,
    deniedIDs,
    busyID,
    resetLink,
    resetResult,
    anyResetInFlight,
    pendingAnnouncement,
    saveBusy,
    resetBusy,
    beginSave,
    beginReset,
    finishSave,
    finishReset,
    refreshCommand,
    deny,
    closeReset,
    copyResetLink,
  }
}