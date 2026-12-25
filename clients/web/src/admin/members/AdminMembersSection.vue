<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { createPasswordResetLink, listAdminAccounts, updateAdminAccount, type AdminAccount } from '../../identity/admin_directory_client'
import { createMemberConflictState } from './conflict_state'
import Comparison from '../../channel/conflict_review/Comparison.vue'
import { avatarBackground, avatarForeground } from '../../design/avatar_color'
import { avatarInitials } from '../../design/avatar_initials'
import { restoreAdminSaveFocus } from './admin_member_save_focus'
import VoiceTimeoutControl from '../voice_timeout/VoiceTimeoutControl.vue'
import ActionButton from '../../shared/action_button/ActionButton.vue'
import { adminRequestMessage } from './admin_member_request_message'
import { createMemberCommandState } from './member_command_state'
import { createMemberFilters } from './member_filters'
import { applySaveFailure, createMemberSaveFeedback } from './member_save_feedback'
import { applyResetFailure, createMemberResetFeedback } from './member_reset_feedback'

const accounts = ref<AdminAccount[]>([]); const cursor = ref<string | undefined>(); const loading = ref(false)
const error = ref<string | null>(null); const status = ref<string | null>(null); const refreshRequiredIDs = ref<Record<string, boolean>>({})
const { saveInFlight, resetInFlight, refreshInFlight, deniedIDs, busyID, resetLink, resetResult, anyResetInFlight, pendingAnnouncement, saveBusy, resetBusy, beginSave, beginReset, finishSave, finishReset, deny, closeReset, copyResetLink, refreshCommand } = createMemberCommandState({ status, error })
const conflictState=createMemberConflictState(),drafts=conflictState.drafts
const { active: activeSaveFeedback, begin: beginSaveFeedback, guard: guardSaveFeedback, settle: settleSaveFeedback, resolve: resolveSaveFeedback, outcomeGeneration: saveOutcomeGeneration } = createMemberSaveFeedback({ drafts, saved: conflictState.saved, rebase: conflictState.rebase })
const { active: activeResetFeedback, begin: beginResetFeedback, blocked: resetBlocked, remember: rememberResetFeedback, guard: guardResetFeedback, settle: settleResetFeedback, clear: clearResetFeedback, warnedIDs: warnedResetIDs } = createMemberResetFeedback()
let alive = true; onBeforeUnmount(() => { alive = false }); const activeActionsID = ref('')
const { search, searchInput, roleFilter, statusFilter, filteredAccounts, hasMemberFilters, resetMemberFilters } = createMemberFilters(accounts)
async function load(next?: string): Promise<boolean> {
  loading.value = true; error.value = null; const readGeneration = saveOutcomeGeneration()
  try {
    const page = await listAdminAccounts(next)
    accounts.value = next ? [...accounts.value, ...page.accounts] : page.accounts
    cursor.value = page.next_cursor
    conflictState.sync(page.accounts)
    for (const account of page.accounts) {
      deniedIDs.value[account.account_id] = false
      // Issue #956 U15 B packet 2b-save review: only a read initiated after the outcome settled may clear the gate.
      refreshRequiredIDs.value[account.account_id] = !resolveSaveFeedback(account.account_id, account, readGeneration); rememberResetFeedback(account.account_id)
    }
    return true
  } catch (cause) { error.value = adminRequestMessage(cause, 'Не удалось загрузить участников.'); return false }
  finally { loading.value = false }
}
// Issue #956 U15 B packet 2b-save: per-account save feedback lives outside the shared directory slots; an unconfirmed outcome gates only this account until an authoritative read resolves it (see member_save_feedback.ts).
async function save(account: AdminAccount, event: MouseEvent): Promise<void> {
  const draft = drafts[account.account_id]; if (!draft||conflictState.conflicts[account.account_id]) return
  const expected=conflictState.baseline[account.account_id]?.updated_at
  if(!expected){error.value='Обновите список: серверная версия аккаунта недоступна.';return}
  const id=account.account_id,targetHere=()=>alive&&accounts.value.some((entry)=>entry.account_id===id)
  if(refreshRequiredIDs.value[id]||deniedIDs.value[id]||!beginSave(id))return
  const trigger=event.currentTarget as HTMLButtonElement,wasFocused=document.activeElement===trigger;beginSaveFeedback(id,expected)
  try {
    await updateAdminAccount(id,draft.role,draft.blocked,undefined,expected)
    refreshRequiredIDs.value[id]=true;guardSaveFeedback(id)
    if(targetHere()&&conflictState.baseline[id]?.updated_at===expected){const refreshed=await load();if(targetHere())settleSaveFeedback(id,{kind:'status',message:refreshed?`Права аккаунта ${account.login} сохранены.`:'Изменения сохранены, но список не обновился. Обновите его перед следующим действием.'})}
  }
  catch(cause){if(alive)await applySaveFailure(id,cause,{deny,capture:(cid)=>conflictState.capture(cid),reload:load,present:targetHere,gate:(cid,feedback)=>{refreshRequiredIDs.value[cid]=true;guardSaveFeedback(cid,feedback)},settle:settleSaveFeedback})}
  finally { finishSave(id); await nextTick(); restoreAdminSaveFocus(trigger, wasFocused, document.activeElement, document.body) }
}
// Issue #956 U15 B packets 2b-reset + 2b-reset-review: the reset command keeps its own per-account feedback outside the shared directory slots; an unconfirmed outcome persists as a gate no read can resolve (the endpoint discloses the URL once and offers no read-back). Every gated account exposes its own explicitly-labelled recovery control (scrolled into view), and recovery happens only through that explicit confirmation; a deferred success focuses the result input only while the trigger still owns focus — focus the user moved elsewhere is never stolen — and a late success of a removed target or a disposed owner discards the link, since the URL is disclosed once and a stale surface must never reveal it or steal focus (see member_reset_feedback.ts).
async function createReset(account: AdminAccount, event: MouseEvent, confirmed = false): Promise<void> {
  const id = account.account_id, trigger = event.currentTarget as HTMLButtonElement, wasFocused = document.activeElement === trigger
  if (refreshRequiredIDs.value[id] || deniedIDs.value[id] || (!confirmed && resetBlocked(id)) || !beginReset(id, trigger)) return
  beginResetFeedback(id); const targetHere = () => alive && accounts.value.some((entry) => entry.account_id === id)
  try {
    const link = await createPasswordResetLink(id); clearResetFeedback(id)
    if (targetHere()) { resetLink.value = { ...link, login: account.login }; await nextTick(); const input = resetResult.value?.querySelector('input'); if (input && wasFocused && trigger.isConnected && (document.activeElement === document.body || document.activeElement === trigger)) input.focus() }
  } catch (cause) {
    if (alive) await applyResetFailure(id, cause, { deny, present: targetHere, gate: (cid, feedback) => guardResetFeedback(cid, feedback), settle: settleResetFeedback, clear: clearResetFeedback })
  } finally {
    finishReset(id)
    await nextTick()
    restoreAdminSaveFocus(trigger, wasFocused, document.activeElement, document.body)
  }
}
const warnedResetAccounts = computed(() => warnedResetIDs.value.flatMap((id) => { const entry = accounts.value.find((entry) => entry.account_id === id); return entry ? [entry] : [] })); const confirmResetRetry = async (account: AdminAccount, event: MouseEvent): Promise<void> => { await createReset(account, event, true) }
watch(() => warnedResetIDs.value.join(','), async () => { await nextTick(); const buttons = document.querySelectorAll<HTMLElement>('.admin-reset-recovery'); buttons[buttons.length - 1]?.scrollIntoView({ block: 'nearest' }) })
onMounted(() => { void load() })
</script>

<template>
  <section class="admin-directory" aria-labelledby="admin-members-title">
    <header class="admin-section-heading"><div><h2 id="admin-members-title">Участники <span>{{ accounts.length }}</span></h2></div><ActionButton variant="secondary" :busy="refreshInFlight" busy-label="Обновляем…" :disabled="loading || refreshInFlight" label="Обновить" @click="refreshCommand(load, $event)" /></header>
    <div class="admin-member-filters"><label><span class="gc-sr-only">Поиск участников</span><input ref="searchInput" v-model="search" type="search" placeholder="Поиск по имени или логину" autocomplete="off"></label><label><span class="gc-sr-only">Фильтр по роли</span><select v-model="roleFilter"><option value="ALL">Все роли</option><option value="MEMBER">Пользователь</option><option value="ADMINISTRATOR">Администратор</option></select></label><label><span class="gc-sr-only">Фильтр по статусу</span><select v-model="statusFilter"><option value="ALL">Любой статус</option><option value="ACTIVE">Активен</option><option value="BLOCKED">Заблокирован</option></select></label></div>
    <div v-if="accounts.length" class="admin-filter-results"><p role="status" aria-live="polite">Показано: {{ filteredAccounts.length }} из {{ accounts.length }} загруженных</p><ActionButton v-if="hasMemberFilters" variant="secondary" label="Сбросить фильтры" @click="resetMemberFilters" /></div>
    <p v-if="loading && !accounts.length" class="state" aria-live="polite">Загружаем список участников…</p>
    <p v-else-if="!loading && !accounts.length && !error" class="state">Участников пока нет.</p>
    <p v-else-if="!loading && accounts.length && !filteredAccounts.length" class="state admin-empty-filter-state" role="status">По текущим фильтрам участников нет.</p>
    <div v-if="accounts.length" class="admin-table-scroll" tabindex="0" aria-label="Таблица участников">
      <table class="admin-table"><thead><tr><th>Пользователь</th><th>Роль</th><th>Доступ</th><th></th></tr></thead><tbody>
        <tr v-for="account in filteredAccounts" :key="account.account_id">
          <td><span class="admin-account-user"><span class="admin-account-avatar" :style="{ backgroundColor: avatarBackground(account.account_id), color: avatarForeground(account.account_id) }">{{ avatarInitials(account.display_name) }}</span><span><strong>{{ account.display_name }}</strong><small>@{{ account.login }}</small></span></span></td>
          <td>{{ account.role === 'ADMINISTRATOR' ? 'Администратор' : 'Пользователь' }}</td>
          <td><span class="admin-account-status" :class="account.blocked ? 'is-blocked' : 'is-active'">{{ account.blocked ? 'Заблокирован' : 'Активен' }}</span></td>
          <td class="admin-account-actions"><button type="button" :aria-label="`Действия с участником ${account.display_name}`" :aria-expanded="activeActionsID === account.account_id" @click="activeActionsID = activeActionsID === account.account_id ? '' : account.account_id">⋯</button><div v-if="activeActionsID === account.account_id" class="admin-account-actions-menu"><label>Роль<select v-model="drafts[account.account_id].role" :disabled="saveInFlight[account.account_id] || resetInFlight[account.account_id] || busyID === account.account_id" :aria-label="`Роль: ${account.login}`"><option value="MEMBER">Участник</option><option value="ADMINISTRATOR">Администратор</option></select></label><label class="admin-block-toggle"><input v-model="drafts[account.account_id].blocked" type="checkbox" :disabled="saveInFlight[account.account_id] || resetInFlight[account.account_id] || busyID === account.account_id" :aria-label="`Заблокирован: ${account.login}`"> Заблокирован</label><ActionButton variant="primary" :busy="saveBusy(account.account_id)" busy-label="Сохраняем…" :disabled="saveInFlight[account.account_id] || resetInFlight[account.account_id] || busyID === account.account_id || deniedIDs[account.account_id] || refreshRequiredIDs[account.account_id]" :aria-label="`Сохранить изменения для ${account.login}`" label="Сохранить" @click="save(account, $event)" /><ActionButton variant="secondary" :busy="resetBusy(account.account_id)" busy-label="Создаём…" :disabled="anyResetInFlight || saveInFlight[account.account_id] || busyID === account.account_id || resetBlocked(account.account_id) || deniedIDs[account.account_id] || refreshRequiredIDs[account.account_id]" :aria-label="`Сбросить пароль для ${account.login}`" label="Сбросить пароль" @click="createReset(account, $event)" /><VoiceTimeoutControl :key="`timeout-desktop-${account.account_id}`" :account-id="account.account_id" :login="account.login" /></div></td>
        </tr>
      </tbody></table>
    </div>
    <div v-if="accounts.length" class="admin-mobile-list" aria-label="Участники гильдии">
      <details v-for="account in filteredAccounts" :key="`mobile-${account.account_id}`" class="admin-mobile-card">
        <summary><span class="admin-mobile-user"><span class="admin-mobile-avatar" :style="{ backgroundColor: avatarBackground(account.account_id), color: avatarForeground(account.account_id) }" aria-hidden="true">{{ avatarInitials(account.display_name) }}</span><span><strong>{{ account.display_name }}</strong><small>@{{ account.login }}</small></span></span><span class="admin-mobile-meta"><span>{{ account.role === 'ADMINISTRATOR' ? 'Администратор' : 'Пользователь' }}</span><span :class="account.blocked ? 'is-blocked' : 'is-active'">{{ account.blocked ? 'Заблокирован' : 'Активен' }}</span></span><svg class="admin-mobile-menu-mark" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" aria-hidden="true"><circle cx="5" cy="12" r="1"/><circle cx="12" cy="12" r="1"/><circle cx="19" cy="12" r="1"/></svg><span class="gc-sr-only">Управление аккаунтом</span></summary>
        <div class="admin-mobile-edit">
          <label>Роль<select v-model="drafts[account.account_id].role" :disabled="saveInFlight[account.account_id] || resetInFlight[account.account_id] || busyID === account.account_id" :aria-label="`Роль: ${account.login}`"><option value="MEMBER">Участник</option><option value="ADMINISTRATOR">Администратор</option></select></label>
          <label class="admin-block-toggle"><input v-model="drafts[account.account_id].blocked" type="checkbox" :disabled="saveInFlight[account.account_id] || resetInFlight[account.account_id] || busyID === account.account_id" :aria-label="`Заблокирован: ${account.login}`"> Заблокирован</label>
          <div class="admin-mobile-actions"><ActionButton variant="primary" :busy="saveBusy(account.account_id)" busy-label="Сохраняем…" :disabled="saveInFlight[account.account_id] || resetInFlight[account.account_id] || busyID === account.account_id || deniedIDs[account.account_id] || refreshRequiredIDs[account.account_id]" label="Сохранить" @click="save(account, $event)" /><ActionButton variant="secondary" :busy="resetBusy(account.account_id)" busy-label="Создаём…" :disabled="anyResetInFlight || saveInFlight[account.account_id] || busyID === account.account_id || resetBlocked(account.account_id) || deniedIDs[account.account_id] || refreshRequiredIDs[account.account_id]" label="Сбросить пароль" @click="createReset(account, $event)" /></div>
        </div>
        <VoiceTimeoutControl :key="`timeout-mobile-${account.account_id}`" :account-id="account.account_id" :login="account.login" />
      </details>
    </div>
    <section v-if="resetLink" ref="resetResult" class="admin-reset-result" role="dialog" aria-modal="false" aria-labelledby="reset-link-title" @keydown.esc.stop.prevent="closeReset">
      <header><h3 id="reset-link-title">Одноразовая ссылка для @{{ resetLink.login }}</h3><button type="button" aria-label="Закрыть и удалить ссылку" @click="closeReset">×</button></header>
      <p>Покажите ссылку пользователю. После закрытия она будет удалена с этого экрана.</p>
      <input :value="resetLink.url" readonly aria-label="Одноразовая ссылка сброса пароля">
      <p>Истекает: <time :datetime="resetLink.expires_at">{{ new Date(resetLink.expires_at).toLocaleString('ru-RU') }}</time></p>
      <button type="button" @click="copyResetLink">Скопировать ссылку</button>
    </section>
    <button v-if="cursor" class="admin-more" type="button" :disabled="loading" @click="load(cursor)">Загрузить ещё</button>
    <Comparison v-for="(conflict,id) in conflictState.conflicts" :key="id" :before="conflictState.summary(conflict.before)" :current="conflict.current ? conflictState.summary(conflict.current) : null" :proposed="conflictState.summary(drafts[id])" :ready="Boolean(conflict.current?.updated_at)" :busy="loading || Boolean(busyID)" @refresh="load()" @discard="conflictState.accept(id,true)" @apply="conflictState.accept(id,false);status='Сравнение подтверждено. Нажмите «Сохранить» у выбранного участника.'" />
    <p v-if="pendingAnnouncement" class="admin-status" role="status" aria-live="polite">{{ pendingAnnouncement }}</p><p v-if="status" class="admin-status" role="status" aria-live="polite">{{ status }}</p><p v-if="error" class="admin-error" role="alert">{{ error }}</p>
    <p v-if="activeSaveFeedback?.kind === 'error'" class="admin-error admin-save-feedback" role="alert">{{ activeSaveFeedback.message }}</p><p v-else-if="activeSaveFeedback" class="admin-status admin-save-feedback" role="status" aria-live="polite">{{ activeSaveFeedback.message }}</p>
    <p v-if="activeResetFeedback?.kind === 'error'" class="admin-error admin-reset-feedback" role="alert">{{ activeResetFeedback.message }}</p><p v-else-if="activeResetFeedback" class="admin-status admin-reset-feedback" role="status" aria-live="polite">{{ activeResetFeedback.message }}</p><button v-for="warned in warnedResetAccounts" :key="warned.account_id" class="admin-reset-recovery" type="button" :disabled="deniedIDs[warned.account_id] || refreshRequiredIDs[warned.account_id]" :aria-label="`Создать новую ссылку восстановления для ${warned.login}`" @click="confirmResetRetry(warned, $event)">Создать новую ссылку для @{{ warned.login }}</button>
  </section>
</template>
