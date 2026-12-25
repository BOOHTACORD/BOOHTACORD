// The U17 stamp admission of the open profile popover (issue #963 U09 B): the volume actions target
// the very row the open popover rendered, so the captured row — taken with its render-bound token
// when the profile opens — stays actionable only while the current roster still carries the very
// same stamp; a replaced session id or an advanced owner scope is refused here with an honest
// reason instead of a silent no-op the slider moves through. The leaf owns the captured ref, the
// stamp equality (the surface-stamp leaf's shared token equality) and the two refusal reasons; the
// panel owns which row is captured on open and released on close, and the live selected row.
import { computed, ref } from 'vue'
import { sameToken } from '../participant_surface_stamp'
import type { VoiceVolumeParticipant } from '../../voice/voice_volume_controls'

const STALE_VOLUME_REASON = 'Настройки громкости устарели — закройте и откройте профиль заново, чтобы настроить их.'
const DEPARTED_VOLUME_REASON = 'Участник вышел из голосового канала — настройка недоступна'

export interface OpenedVolumeStampDeps {
  /** The panel's own live row for the selected profile — the one source of the current stamp. */
  selectedRow: () => VoiceVolumeParticipant | null
  /** Whether the open profile came from the voice roster; the stamp family only gates roster opens. */
  openedFromVoiceRoster: () => boolean
  /** The panel's active voice channel id, or null while no channel is active. */
  activeChannelID: () => string | null
}

export function useOpenedVolumeStamp(deps: OpenedVolumeStampDeps) {
  const captured = ref<VoiceVolumeParticipant | null>(null)
  const stale = computed(() => Boolean(captured.value && deps.selectedRow()) && !sameToken(captured.value?.token, deps.selectedRow()?.token))
  const unavailableReason = computed<string | null>(() => {
    if (!deps.openedFromVoiceRoster() || !deps.activeChannelID()) return null
    if (!deps.selectedRow()) return DEPARTED_VOLUME_REASON
    if (stale.value) return STALE_VOLUME_REASON
    return null
  })
  return { captured, unavailableReason }
}