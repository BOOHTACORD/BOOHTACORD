import type { Ref } from 'vue'
import type { RealtimeTrigger } from '../../telemetry/client_tracing'
import type { RealtimeState } from './controller'
import { MalformedRealtimeEnvelope } from './socket_envelope'

export function createDeliveryFailure(
  isCurrent: () => boolean,
  error: Ref<string | null>,
  state: Ref<RealtimeState>,
  fail: (reason: RealtimeTrigger) => void,
): (cause: unknown) => void {
  return cause => {
    if (!isCurrent()) return
    error.value = cause instanceof Error ? cause.message : 'РќРµ СѓРґР°Р»РѕСЃСЊ РѕР±РЅРѕРІРёС‚СЊ РґР°РЅРЅС‹Рµ РїРѕСЃР»Рµ РІРѕСЃСЃС‚Р°РЅРѕРІР»РµРЅРёСЏ СЃРІСЏР·Рё.'
    state.value = 'ERROR'
    fail(cause instanceof MalformedRealtimeEnvelope ? 'malformed_envelope' : 'processing_error')
  }
}
