<script setup lang="ts">
import { nextTick, onBeforeUnmount, onMounted, ref } from 'vue'
import { containModalTab } from '../accessibility/modal_tab_focus'
import ActionButton from '../shared/action_button/ActionButton.vue'
import DialogShell from '../shared/dialog_shell/DialogShell.vue'

const props = defineProps<{ id: string; title: string; confirmLabel: string }>()
const dialog = ref<HTMLDialogElement | null>(null)
const message = ref('')
// Synchronous admission (issue #952 packet-3e8): the ask is recorded before the first await, so a
// same-task duplicate is refused without touching the original message or opener, and a cancel()
// landing before the deferred open settles the caller and suppresses the stale showModal. The
// admission identity keeps a superseded ask's late continuation or a stale close event away from a
// later dialog; the opener is captured per admission, so only a UI cancel restores focus and an
// owner cancel never steals focus from the control the user moved to.
interface Admission { opener: HTMLElement | null; resolve: (confirmed: boolean) => void }
let admission: Admission | null = null
let opened: Admission | null = null
let lastClickedOpener: HTMLElement | null = null
let lastClickAt = 0

function rememberClickedOpener(event: MouseEvent): void {
  const target = event.target
  const candidate = target instanceof Element
    ? target.closest<HTMLElement>('button, input[type="button"], input[type="submit"], a[href], [role="button"], [tabindex]:not([tabindex="-1"])')
    : null
  if (candidate) {
    lastClickedOpener = candidate
    lastClickAt = performance.now()
  }
}

function ask(text: string): Promise<boolean> {
  if (admission) return Promise.resolve(false)
  const active = document.activeElement instanceof HTMLElement && document.activeElement !== document.body
    ? document.activeElement
    : null
  const current: Admission = { opener: active ?? (performance.now() - lastClickAt <= 1000 ? lastClickedOpener : null), resolve: () => {} }
  message.value = text
  return new Promise<boolean>((resolve) => {
    current.resolve = resolve
    admission = current
    void nextTick(() => {
      if (admission !== current) return
      try { dialog.value?.showModal() } catch { finish(current, false, true); return }
      if (dialog.value?.open) opened = current
      else finish(current, false, true)
    })
  })
}

function finish(current: Admission, confirmed: boolean, restoreFocus: boolean): void {
  if (admission !== current) return
  admission = null
  opened = null
  if (dialog.value?.open) dialog.value.close()
  current.resolve(confirmed)
  if (!confirmed && restoreFocus) {
    const opener = current.opener
    if (opener?.isConnected) void nextTick(() => { if (opener.isConnected) opener.focus({ preventScroll: true }) })
  }
}

function settle(confirmed: boolean): void {
  if (admission) finish(admission, confirmed, true)
}

// A close event settles only the dialog that is actually open for the current admission, so a stale
// event from an earlier dialog can never cancel a later ask that re-opened the same element.
function closeFromDialog(): void {
  if (!admission || opened !== admission || dialog.value?.open) return
  settle(false)
}

onMounted(() => document.addEventListener('click', rememberClickedOpener, true))
onBeforeUnmount(() => settle(false))
onBeforeUnmount(() => document.removeEventListener('click', rememberClickedOpener, true))
function containKeys(event: KeyboardEvent): void {
  if (event.key === 'Escape') event.stopPropagation()
  containModalTab(event, dialog.value)
}
// A backdrop click targets the dialog element itself; only clicks outside the surface cancel.
function dismissFromBackdrop(event: MouseEvent): void {
  if (!dialog.value || event.target !== dialog.value) return
  const rect = dialog.value.getBoundingClientRect()
  if (event.clientX < rect.left || event.clientX > rect.right || event.clientY < rect.top || event.clientY > rect.bottom) settle(false)
}

// Owner-initiated cancellation (target/account invalidation): the caller settles with false and the
// pending dialog — if the deferred open already ran — closes without moving focus, because the focus
// now belongs to the control the user switched to.
function cancel(): boolean {
  if (!admission) return false
  finish(admission, false, false)
  return true
}
defineExpose({ ask, cancel })
</script>

<template>
  <dialog ref="dialog" class="admin-confirm-dialog" aria-modal="true" :aria-labelledby="`${props.id}-title`" :aria-describedby="`${props.id}-message`" @cancel.prevent="settle(false)" @close="closeFromDialog" @click="dismissFromBackdrop" @keydown="containKeys">
    <DialogShell>
      <template #header><h3 :id="`${props.id}-title`">{{ title }}</h3></template>
      <p :id="`${props.id}-message`">{{ message }}</p>
      <template #footer><div class="admin-confirm-actions">
        <ActionButton type="button" variant="secondary" autofocus label="Отмена" @click="settle(false)" />
        <ActionButton type="button" variant="destructive" :label="props.confirmLabel" @click="settle(true)" />
      </div></template>
    </DialogShell>
  </dialog>
</template>
