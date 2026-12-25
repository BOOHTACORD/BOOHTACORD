import { computed, ref, type Ref } from 'vue'

export interface CategoryEditorFeedback {
  error: Ref<string | null>
  status: Ref<string | null>
  pending: Ref<boolean>
  needsRefresh: Ref<boolean>
}

// The owner-local command state that is not the editor's: the create draft, the two local
// mutation gates, the local feedback pair, the derived busy gate that keeps every sibling control
// natively disabled, and the single feedback reset each admitted command opens with (the local pair
// plus the editor's error/status). Split out unchanged from the owner so the command wrappers stay
// readable inside the hard line budget, mirroring the member command-state leaf.
export function createCategoryCommandState(editor: CategoryEditorFeedback) {
  const newName = ref('')
  const mutating = ref(false)
  const creating = ref(false)
  const localError = ref<string | null>(null)
  const localStatus = ref<string | null>(null)
  const busy = computed(() => mutating.value || creating.value || editor.pending.value || editor.needsRefresh.value)
  function resetFeedback(): void { localError.value = null; localStatus.value = null; editor.error.value = null; editor.status.value = null }
  return { busy, creating, localError, localStatus, mutating, newName, resetFeedback }
}