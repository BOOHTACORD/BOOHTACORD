<script setup lang="ts">
import { onBeforeUnmount,nextTick,ref,watch } from 'vue'
import { inspectClosure,type Closure } from './client'
import ActionButton from '../../shared/action_button/ActionButton.vue'
const props=defineProps<{channelId:string}>()
const result=ref<Closure|null>(null),error=ref(''),busy=ref(false),now=ref(Date.now())
let generation=0,abort:AbortController|null=null,timer:ReturnType<typeof setInterval>|null=null
// The manual re-check is the only admitted path: busy.value is set synchronously before the first
// await, so same-task duplicates and synthetic re-dispatch are refused while the GET is held, while
// the channel-change watcher keeps its own intentional refresh and the abort/generation fence. The
// recorded trigger regains focus only when the request stayed on the current generation, it actually
// held focus and the focus actually fell to the body — an independent focus is never stolen from.
async function refresh():Promise<boolean> {
  abort?.abort();abort=new AbortController();const current=++generation;busy.value=true
  try {const value=await inspectClosure(props.channelId,abort.signal);if(current===generation){result.value=value;error.value=''};return current===generation}
  catch(cause){if(current===generation) error.value=cause instanceof Error?cause.message:'Состояние недоступно.';return current===generation}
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
watch(()=>props.channelId,()=>{result.value=null;void refresh()},{immediate:true})
timer=setInterval(()=>{now.value=Date.now()},1000)
onBeforeUnmount(()=>{generation++;abort?.abort();if(timer) clearInterval(timer)})
</script>
<template>
  <section role="region" aria-label="Серверные фазы закрытия голосовой комнаты">
    <ol v-if="result">
      <li>Вход: {{ result.admission_closed ? 'закрыт' : 'открыт' }}</li>
      <li>Отзыв в SFU: {{ result.pending_revocations ? `ожидается (${result.pending_revocations})` : 'очередь завершена' }}</li>
      <li>Комната пуста: {{ result.room_empty === null ? 'не подтверждено' : result.room_empty ? 'подтверждено SFU' : 'ещё есть участники' }}</li>
      <li>Завершение: {{ result.phase === 'finalized' ? 'подтверждено сервером' : 'ожидается' }}</li>
    </ol>
    <p v-if="result?.detail" role="status">SFU недоступен. Пустая комната и завершение не подтверждены.</p>
    <p v-if="result" role="status">Проверено {{ Math.max(0,Math.floor((now-Date.parse(result.checked_at))/1000)) }} с назад. Повторная проверка не изменяет комнату.</p>
    <p v-if="error" role="alert">{{ error }}</p>
    <ActionButton type="button" variant="secondary" :busy="busy" :disabled="busy" label="Проверить серверные фазы" busy-label="Проверяем…" @click="request" />
  </section>
</template>
