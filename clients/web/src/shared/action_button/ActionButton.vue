<!-- Shared ActionButton: paint, accessible name and the busy gate live here; the consuming
     surface keeps geometry (min-height, padding, radius) through its own container rules.
     Click is consumed by intercept(), so a busy button can never re-issue its command and an
     idle submit keeps its native form-submission default. When busyLabel is supplied, both
     labels are reserved in one grid cell, so the pending swap changes only the visible name,
     never the control box, and the hidden label stays out of the accessible name. The shared
     :focus-visible token in foundation.css owns the ring; nothing here suppresses or replaces it. -->
<script setup lang="ts">
import { computed, ref, useAttrs, useSlots } from 'vue'

defineOptions({ inheritAttrs: false })

const props = withDefaults(defineProps<{ variant: 'primary' | 'secondary' | 'destructive'; label: string; busyLabel?: string; type?: 'button' | 'submit'; busy?: boolean; disabled?: boolean }>(), { type: 'button', busy: false, disabled: false })
const attrs = useAttrs()
const slots = useSlots()
const root = ref<HTMLButtonElement | null>(null)
// The component owns the single click path, so the fallthrough excludes onClick: busy blocks
// the command, idle forwards to the consumer handler(s) and leaves the default action intact.
const passThrough = computed(() => Object.fromEntries(Object.entries(attrs).filter(([name]) => name !== 'onClick')))

function intercept(event: MouseEvent): void {
  if (props.busy) { event.preventDefault(); event.stopImmediatePropagation(); return }
  const handler = attrs.onClick as ((event: MouseEvent) => void) | ((event: MouseEvent) => void)[] | undefined
  if (typeof handler === 'function') handler(event)
  else if (Array.isArray(handler)) for (const entry of handler) entry(event)
}

defineExpose({ focus: () => root.value?.focus() })
</script>

<template>
  <button ref="root" :class="['action-button', `action-button--${props.variant}`]" :type="props.type" :disabled="props.disabled" :aria-busy="props.busy ? 'true' : undefined" v-bind="passThrough" @click="intercept">
    <span v-if="slots.icon" class="action-button__icon" aria-hidden="true"><slot name="icon" /></span>
    <span v-if="props.busyLabel" class="action-button__labels">
      <span class="action-button__label" :class="{ 'action-button__label--hidden': props.busy }" :aria-hidden="props.busy ? 'true' : undefined">{{ props.label }}</span>
      <span class="action-button__label" :class="{ 'action-button__label--hidden': !props.busy }" :aria-hidden="!props.busy ? 'true' : undefined">{{ props.busyLabel }}</span>
    </span>
    <span v-else class="action-button__label">{{ props.label }}</span>
  </button>
</template>