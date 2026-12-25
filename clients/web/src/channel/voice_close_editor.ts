import { getCurrentScope, onScopeDispose, ref } from 'vue'

import type { AdminTopologyRequest } from './admin_topology_client'
import type { TopologyCategory } from './topology_client'
import { commandFailureFeedback } from '../request_feedback'
import { closeVoiceAdmission, VoiceCloseError } from './voice_close_client'

export interface VoiceCloseSnapshot { accountId?: string; categories: TopologyCategory[]; revision: number; selectedChannelId: string }
export type VoiceClosePhase = 'idle' | 'pending' | 'finalized'

// Issue #965 U18 B packet 2: the mutation-side lines speak the approved plain closure vocabulary —
// the same admitted pending meaning the closure outcome mapping uses and the same authoritative
// finalization wording — so the parent surface never restates the technical SFU/lease progress the
// authoritative phase leaf measures. The phase machine, every fence and the failure policy are
// unchanged; the technical evidence lives in the component's collapsed details and the phase leaf.
const pendingStatus = 'Вход в голосовой канал закрыт. Отключаем текущих участников — окончание отключения ещё ожидается.'
const finalizedStatus = 'Удаление голосового канала подтверждено сервером.'

export function createVoiceCloseEditor(snapshot: () => VoiceCloseSnapshot, changed: () => void,
  confirm: (message: string, stillCurrent: () => boolean) => boolean | Promise<boolean>, request?: AdminTopologyRequest) {
  const pending = ref(false)
  const needsRefresh = ref(false)
  const blocked = ref(false)
  const error = ref<string | null>(null)
  const status = ref<string | null>(null)
  const phase = ref<VoiceClosePhase>('idle')
  let conflictRevision = -1, revisionBlocked = false
  let closingId = ''
  const closingChannelId=ref('')
  let acceptedRevision = -1
  // Issue #956 U15 B packet 2a review round 2: an unconfirmed outcome (lost response/timeout/other-5xx)
  // gates its own account+target context until a genuinely new authoritative snapshot — a new
  // categories identity of that same account — resolves it; per-target gates never overwrite each
  // other and another actor's ACL-filtered view never resolves them. A 409/success revision gate is
  // world-level ("wait for a newer revision"); a 401/403/404 retirement lifts only for a new account.
  let gates: { account?: string; target: string; categories: TopologyCategory[] }[] = []
  let blockedAccount: string | undefined
  let alive = true
  let confirming = false
  function dispose(): void { alive = false }
  if (getCurrentScope()) onScopeDispose(dispose)
  // Issue #956 U15 B packet 2a review round 2: the settled proof and the per-context gates belong to
  // the account+target that raised them; an explicit change voids them for the new context but never
  // forgets the gated one, and the monotonic generation fences A→B→A revisits snapshot equality cannot.
  const baseline = snapshot()
  let seenAccount = baseline.accountId, seenTarget = baseline.selectedChannelId, generation = 0

  function selectedVoice() {
    const current = snapshot()
    return current.categories.flatMap(({ channels }) => channels).find(({ id, kind }) => id === current.selectedChannelId && kind === 'VOICE')
  }

  function refreshFlag(): void { const latest = snapshot(); needsRefresh.value = gates.some((gate) => gate.account === latest.accountId && gate.target === latest.selectedChannelId) || revisionBlocked }

  function sync(): void {
    const current = snapshot()
    if (current.accountId !== seenAccount || current.selectedChannelId !== seenTarget) {
      seenAccount = current.accountId; seenTarget = current.selectedChannelId; generation += 1; phase.value = 'idle'; status.value = null
      closingId = ''; closingChannelId.value = ''; acceptedRevision = -1; if (!blocked.value) error.value = null
    }
    gates = gates.filter((gate) => !(gate.account === current.accountId && current.categories !== gate.categories))
    if (revisionBlocked && current.revision > conflictRevision) revisionBlocked = false
    refreshFlag()
    if (blocked.value && current.accountId !== blockedAccount) { blocked.value = false; error.value = null }
    if (closingId && current.revision >= acceptedRevision) {
      const channel = current.categories.flatMap(({ channels }) => channels).find(({ id }) => id === closingId)
      phase.value = channel ? 'pending' : 'finalized'
      status.value = channel ? pendingStatus : finalizedStatus
    } else if (!closingId && selectedVoice()?.admissionClosed) { phase.value = 'pending'; status.value = pendingStatus }
    else if (!closingId && phase.value === 'pending') { phase.value = 'idle'; status.value = null }
  }

  async function close(): Promise<boolean> {
    const current = snapshot(), epoch = generation
    if (!alive || !current.accountId || confirming) return false
    const channel = selectedVoice()
    if (!channel || channel.admissionClosed || pending.value || needsRefresh.value || blocked.value || current.revision < 1) return false
    const stillCurrent = () => {
      const latest = snapshot()
      const latestChannel = latest.categories.flatMap(({ channels }) => channels).find(({ id }) => id === channel.id)
      return latest.accountId === current.accountId && latest.categories === current.categories && latest.revision === current.revision
        && latest.selectedChannelId === current.selectedChannelId && latestChannel?.kind === 'VOICE'
        && latestChannel.name === channel.name && !latestChannel.admissionClosed && generation === epoch
    }
    // Issue #956 U15 B packet 2a review round 3: a late outcome still guards its origin account+target
    const guardOrigin = (): void => { gates.push({ account: current.accountId, target: current.selectedChannelId, categories: current.categories }); refreshFlag() }
    // Issue #956 U15 B packet 2a review: the confirmation admission is synchronous — a duplicate
    // activation while the dialog is held is refused here, and the deferred result re-checks alive.
    confirming = true
    try { if (!await confirm(`Закрыть вход в голосовой канал «${channel.name}»? Участникам будет отправлена причина. Отключение участников может занять время.`, stillCurrent) || !alive || !stillCurrent()) return false } finally { confirming = false }
    error.value = null
    status.value = null
    pending.value = true
    try {
      const result = await closeVoiceAdmission(channel.id, current.revision, request)
      // A late result never lands on a moved account, target or context; the fenced late outcome
      // still guards its origin against a stale-revision duplicate until that actor's own fresh read.
      if (!alive) return true
      if (!stillCurrent()) { guardOrigin(); return true }
      closingId = result.id; closingChannelId.value = result.id; acceptedRevision = result.revision; conflictRevision = current.revision
      revisionBlocked = true; needsRefresh.value = true; phase.value = 'pending'
      status.value = pendingStatus
      changed()
      return true
    } catch (cause) {
      if (!alive) return false
      if (cause instanceof VoiceCloseError && cause.status === 409 && stillCurrent()) {
        error.value = cause.message
        conflictRevision = current.revision; revisionBlocked = true
        needsRefresh.value = true
        changed()
        return false
      }
      const feedback = commandFailureFeedback(cause, 'Не удалось закрыть вход в голосовой канал.')
      if (feedback.kind === 'uncertain') {
        guardOrigin()
        if (stillCurrent()) error.value = feedback.message
      } else if (stillCurrent()) {
        error.value = feedback.message
        if (feedback.blocked) { blocked.value = true; blockedAccount = current.accountId }
      }
      return false
    } finally { pending.value = false }
  }

  return { blocked, close,closingChannelId,dispose,error,needsRefresh,pending,phase,status,sync }
}
