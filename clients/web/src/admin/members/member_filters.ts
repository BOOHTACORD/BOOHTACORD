import { computed, nextTick, ref, type Ref } from 'vue'
import type { AdminAccount } from '../../identity/admin_directory_client'

// The members filter domain: the three drafts, the derived visible rows and the purely local
// reset. The reset clears all three drafts without a single request, and because the activated
// trigger disappears together with the filters, focus returns to the real search input only when
// it stayed on the removed trigger or body — an unrelated focus is never stolen.
export function createMemberFilters(accounts: Ref<AdminAccount[]>) {
  const search = ref('')
  const searchInput = ref<HTMLInputElement | null>(null)
  const roleFilter = ref<'ALL' | AdminAccount['role']>('ALL')
  const statusFilter = ref<'ALL' | 'ACTIVE' | 'BLOCKED'>('ALL')
  const filteredAccounts = computed(() => accounts.value.filter((account) => (roleFilter.value === 'ALL' || account.role === roleFilter.value) && (statusFilter.value === 'ALL' || (statusFilter.value === 'BLOCKED') === account.blocked) && `${account.display_name} ${account.login}`.toLocaleLowerCase().includes(search.value.trim().toLocaleLowerCase())))
  const hasMemberFilters = computed(() => Boolean(search.value.trim()) || roleFilter.value !== 'ALL' || statusFilter.value !== 'ALL')
  async function resetMemberFilters(event: MouseEvent): Promise<void> {
    const trigger = event.currentTarget as HTMLButtonElement | null
    const wasFocused = document.activeElement === trigger
    search.value = ''
    roleFilter.value = 'ALL'
    statusFilter.value = 'ALL'
    await nextTick()
    if (wasFocused && (document.activeElement === document.body || document.activeElement === trigger)) searchInput.value?.focus()
  }
  return { search, searchInput, roleFilter, statusFilter, filteredAccounts, hasMemberFilters, resetMemberFilters }
}