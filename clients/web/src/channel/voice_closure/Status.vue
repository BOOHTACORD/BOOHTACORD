<script setup lang="ts">
import { computed,onBeforeUnmount,nextTick,ref,watch } from 'vue'
import { inspectClosure } from './client'
import { closureFailureMessage,closureStatusLine,type ClosureFailureKind,type ClosureInspection,type MeasuredClosure } from './outcome'
import ActionButton from '../../shared/action_button/ActionButton.vue'
const props=defineProps<{channelId:string;accountId?:string}>()
// Issue #965 U18 B packet-2 follow-up (identity fence): the leaf reports its scoped measurement
// result to the owner as display-only reconciliation input — the account identity and the inspected
// channel the inspection was made under travel with the validated inspection, and every context
// change (channel or account, including the initial one) clears it, so no stale proof crosses a
// room, an account or a replacement. The measurement lifecycle, the abort/generation fence and the
// single-GET ownership stay with this leaf; the emit adds no request, no transition and no second
// state machine.
const emit=defineEmits<{ measured: [payload: MeasuredClosure | null] }>()
const result=ref<ClosureInspection|null>(null),failure=ref<ClosureFailureKind|null>(null),busy=ref(false),now=ref(Date.now())
const detailsNode=ref<HTMLDetailsElement|null>(null)
let generation=0,abort:AbortController|null=null,timer:ReturnType<typeof setInterval>|null=null
// The manual re-check is the only admitted path: busy.value is set synchronously before the first
// await, so same-task duplicates and synthetic re-dispatch are refused while the GET is held, while
// the context-change watcher (channel or account) keeps its own intentional refresh and the
// abort/generation fence. The recorded trigger regains focus only when the request stayed on the
// current generation, it actually held focus and the focus actually fell to the body — an
// independent focus is never stolen from.
// Issue #965 U18 B packet 1: a failed re-check keeps the prior evidence as stale — the typed outcome
// only replaces it with a fresh inspection, the status line names it as an unconfirmed previous
// result, and the one-second clock tick feeds no live region, so nothing is re-announced on polling.
async function refresh():Promise<boolean> {
  abort?.abort();abort=new AbortController();const current=++generation;busy.value=true
  const scope={channelId:props.channelId,accountId:props.accountId}
  try {const outcome=await inspectClosure(props.channelId,abort.signal);if(current===generation){if(outcome.ok){result.value=outcome.inspection;failure.value=null;emit('measured',{...scope,inspection:outcome.inspection})}else{failure.value=outcome.failure}};return current===generation}
  finally {if(current===generation) busy.value=false}
}
async function request(event:MouseEvent):Promise<void> {
  if(busy.value) return
  const admitted=event.currentTarget as HTMLElement,focused=document.activeElement===admitted
  if(!await refresh()) return
  if(!focused) return
  await nextTick()
  if(document.activeElement!==document.body&&document.activeElement!==admitted) return
  if(admitted.isConnected&&!admitted.hasAttribute('disabled')) admitted.focus()
}
// The technical evidence is a native collapsed disclosure: Tab reaches the summary and Enter/Space
// toggle it natively; Escape closes it and returns the focus to the summary instead of losing it.
// The evidence carries measured phase values, the SFU detail and the check age — never a raw error
// text, a secret or an identifier.
function collapseTechnicalDetails():void {
  const node=detailsNode.value
  if(!node?.open) return
  node.open=false
  node.querySelector<HTMLElement>('summary')?.focus()
}
const statusLine=computed(()=>closureStatusLine(busy.value,result.value,failure.value))
const failureMessage=computed(()=>failure.value?closureFailureMessage(failure.value):'')
const ageSeconds=computed(()=>result.value?Math.max(0,Math.floor((now.value-Date.parse(result.value.checkedAt))/1000)):0)
watch(()=>[props.channelId,props.accountId],()=>{result.value=null;failure.value=null;emit('measured',null);void refresh()},{immediate:true})
timer=setInterval(()=>{now.value=Date.now()},1000)
onBeforeUnmount(()=>{generation++;abort?.abort();if(timer) clearInterval(timer)})
</script>
<template>
  <section role="region" aria-label="Серверные фазы закрытия голосовой комнаты">
    <p v-if="statusLine" role="status">{{ statusLine }}</p>
    <p v-if="failureMessage" role="alert">{{ failureMessage }}</p>
    <details v-if="result" ref="detailsNode" class="voice-closure-details" @keydown.esc="collapseTechnicalDetails">
      <summary>Технические сведения</summary>
      <ol>
        <li>Вход: {{ result.admissionClosed ? 'закрыт' : 'открыт' }}</li>
        <li>Отзыв в SFU: {{ result.pendingRevocations ? `ожидается (${result.pendingRevocations})` : 'очередь завершена' }}</li>
        <li>Комната пуста: {{ result.roomEmpty === null ? 'не подтверждено' : result.roomEmpty ? 'подтверждено SFU' : 'ещё есть участники' }}</li>
        <li>Завершение: {{ result.phase === 'finalized' ? 'подтверждено сервером' : 'ожидается' }}</li>
      </ol>
      <p v-if="result.detail">SFU недоступен. Пустая комната и завершение не подтверждены.</p>
      <p>Проверено {{ ageSeconds }} с назад. Повторная проверка не изменяет комнату.</p>
    </details>
    <ActionButton type="button" variant="secondary" :busy="busy" :disabled="busy" label="Проверить серверные фазы" busy-label="Проверяем…" @click="request" />
  </section>
</template>
<style scoped>
.voice-closure-details { min-width: 0; margin-top: var(--gc-space-2); }
.voice-closure-details > summary { min-height: var(--gc-size-control); display: list-item; align-content: center; cursor: pointer; overflow-wrap: anywhere; }
.voice-closure-details > summary:focus-visible { outline: 2px solid var(--gc-focus); outline-offset: 2px; }
.voice-closure-details > :not(summary) { margin-top: var(--gc-space-2); }
</style>