<!-- Shared TextField over a native input: native label association, value/input events,
     helper and error descriptions with stable unique ids, aria state, readonly/disabled and
     an explicit public focus handle. Validation, submit and domain state stay with the
     consuming form; the shared :focus-visible token in foundation.css owns the focus ring. -->
<script setup lang="ts">
import { computed, ref, useAttrs, useId } from 'vue'

defineOptions({ inheritAttrs: false })
const props = defineProps<{ modelValue: string; label: string; helper?: string; error?: string; disabled?: boolean; readonly?: boolean }>()
const emit = defineEmits<{ 'update:modelValue': [value: string]; input: [event: Event] }>()
const attrs = useAttrs()
const uid = useId()
const fieldId = computed(() => (attrs.id as string | undefined) ?? `${uid}-input`)
const helperId = `${uid}-helper`
const errorId = `${uid}-error`
// Caller-supplied aria-describedby ids are merged with the generated helper/error ids and deduplicated,
// so a native attribute augments rather than replaces the component descriptions. The merged description and
// the error validity state are both bound after v-bind="attrs", so the internal error stays authoritative:
// an active error always renders aria-invalid="true" and a caller-supplied native aria-invalid cannot override it.
const describedBy = computed(() => {
  const external = String(attrs['aria-describedby'] ?? '').split(/\s+/).filter(Boolean)
  const internal = [props.helper ? helperId : '', props.error ? errorId : ''].filter(Boolean)
  return [...new Set([...external, ...internal])].join(' ') || undefined
})
const input = ref<HTMLInputElement | null>(null)
let composing = false

function commit(value: string, event: Event): void {
  emit('update:modelValue', value)
  emit('input', event)
}

function onInput(event: Event): void {
  if (composing) return
  commit((event.target as HTMLInputElement).value, event)
}

function onCompositionStart(): void { composing = true }

function onCompositionEnd(event: CompositionEvent): void {
  composing = false
  commit((event.target as HTMLInputElement).value, event)
}

function focus(): void { input.value?.focus() }
defineExpose({ focus })
</script>

<template>
  <div class="text-field">
    <label class="text-field__label" :for="fieldId">{{ props.label }}</label>
    <input ref="input" class="text-field__input" :id="fieldId" :value="props.modelValue" :disabled="props.disabled" :readonly="props.readonly" v-bind="attrs" :aria-invalid="props.error ? 'true' : undefined" :aria-describedby="describedBy" @input="onInput" @compositionstart="onCompositionStart" @compositionend="onCompositionEnd" />
    <p v-if="props.helper" :id="helperId" class="text-field__helper">{{ props.helper }}</p>
    <p v-if="props.error" :id="errorId" class="text-field__error" role="alert">{{ props.error }}</p>
  </div>
</template>