// Issue #965 U18 B packet-2 follow-up (identity fence): the display-only reconciliation between the
// parent form's mutation-pending proof and the authoritative phase leaf's scoped measurement. The
// pending proof is retired only while the phase is pending and the measured inspection belongs to
// the displayed channel and the account identity it was made under — so no stale proof crosses a
// room switch, an account switch or a late response, and only the measured phase retires the proof
// (never an admission result or a lease count). This is parent display state, not a second state
// machine: no request, no transition — the leaf owns the measurement lifecycle and the server owns
// the phases, and the pending proof keeps its text, role, neutral paint and focus announcement.
import { computed, ref } from 'vue'

import type { MeasuredClosure } from './voice_closure/outcome'

export function createPendingProofFence(isPending: () => boolean, displayedChannelId: () => string, displayedAccountId: () => string | undefined) {
  const measured = ref<MeasuredClosure | null>(null)
  const superseded = computed(() => isPending() && measured.value !== null
    && measured.value.channelId === displayedChannelId()
    && measured.value.accountId === displayedAccountId()
    && measured.value.inspection.phase === 'finalized')
  return { superseded, onMeasured: (payload: MeasuredClosure | null): void => { measured.value = payload } }
}