<script setup lang="ts">
import { onBeforeUnmount,ref,watch } from 'vue'
import { emojis,setReaction,type Emoji,type Reaction,type ReactionKind } from './client'
import { readReactionFor } from './batch'
import { subscribeSocialHints } from './hints'
const props=defineProps<{kind:ReactionKind;conversationId:string;messageId:string;pickerOpen:boolean}>()
const rows=ref<Reaction[]>([]),canPin=ref(false),loading=ref(false),busy=ref(false),error=ref('')
let sequence=0,alive=true
const key=()=>`${props.kind}:${props.conversationId}:${props.messageId}`
const mine=(emoji:Emoji)=>rows.value.find(row=>row.emoji===emoji)?.mine??false
const count=(emoji:Emoji)=>rows.value.find(row=>row.emoji===emoji)?.count??0
async function load(strict=false):Promise<void> {
  const ticket=++sequence;loading.value=true;error.value=''
  try { const page=await readReactionFor(props.kind,props.conversationId,props.messageId);if(!alive||ticket!==sequence)return;rows.value=page.rows;canPin.value=page.canPin }
  catch(reason){if(alive&&ticket===sequence){rows.value=[];canPin.value=false;error.value=reason instanceof Error?reason.message:'Реакции недоступны.'}if(strict&&alive&&ticket===sequence)throw reason}
  finally{if(alive&&ticket===sequence)loading.value=false}
}
async function toggle(emoji:Emoji):Promise<void> {
  if(busy.value||loading.value||error.value)return
  const target=key(),present=!mine(emoji);busy.value=true
  try {await setReaction(props.kind,props.conversationId,props.messageId,emoji,present);if(alive&&key()===target)await load()}
  catch(reason){if(alive&&key()===target)error.value=reason instanceof Error?reason.message:'Не удалось изменить реакцию.'}
  finally{if(alive)busy.value=false}
}
watch(()=>[props.kind,props.conversationId,props.messageId],()=>{rows.value=[];canPin.value=false;if(props.conversationId)void load()},{immediate:true})
const stop=props.conversationId && subscribeSocialHints(hint=>{if(!hint||hint.kind===props.kind&&hint.conversationId===props.conversationId&&hint.messageId===props.messageId)return load(true)})
onBeforeUnmount(()=>{alive=false;sequence++;if(stop)stop()})
</script>
<template>
  <div class="reaction-tools" role="group" aria-label="Реакции на сообщение">
    <div v-if="!loading&&!error&&rows.some(row=>row.count>0)" class="reaction-counts" role="group" aria-label="Установленные реакции">
      <button v-for="reaction in rows.filter(row=>row.count>0)" :key="reaction.emoji" type="button" :disabled="busy" :aria-label="`Реакция ${reaction.emoji}`" :aria-pressed="reaction.mine" @click="toggle(reaction.emoji)">{{reaction.emoji}} <span>{{reaction.count}}</span></button>
    </div>
    <slot :can-pin="canPin&&!loading&&!error" />
    <div v-if="pickerOpen" class="reaction-palette" role="group" aria-label="Выбор реакции" :aria-busy="loading||busy">
        <!-- Keep keyboard focus while the guarded mutation and refresh are pending. -->
        <button v-for="emoji in emojis" :key="emoji" type="button" :aria-disabled="loading||busy||Boolean(error)" :aria-label="`Реакция ${emoji}`" :aria-pressed="mine(emoji)" @click="toggle(emoji)">{{emoji}}<span v-if="!loading&&!error&&count(emoji)"> {{count(emoji)}}</span></button>
    </div>
    <span v-if="loading" role="status" :class="{ 'gc-sr-only': !pickerOpen && !busy }">Загрузка реакций…</span><span v-if="error" role="alert">{{error}} <button type="button" :disabled="loading||busy" @click="load()">Обновить реакции</button></span>
  </div>
</template>
<style scoped>
.reaction-tools { display: flex; gap: 6px; flex-wrap: wrap; align-items: center; font-size: 0.75rem; }
.reaction-counts, .reaction-palette { display: flex; gap: 4px; flex-wrap: wrap; align-items: center; }
.reaction-palette { margin-top: 2px; }
.reaction-tools button { min-height: 28px; border: 1px solid var(--gc-border); border-radius: 14px; background: transparent; color: inherit; padding: 3px 8px; }
.reaction-tools button[aria-pressed="true"] { border-color: var(--gc-accent); background: var(--gc-panel); }
.reaction-tools button:focus-visible { outline: 2px solid var(--gc-focus); outline-offset: 2px; }
@media (max-width:600px),(hover:none),(pointer:coarse) { .reaction-tools button { min-width: 44px; min-height: 44px; } }
</style>
