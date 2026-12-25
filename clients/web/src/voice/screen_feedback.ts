import { ScreenPublisherOperationError } from './screen_publisher/types'
import type { ScreenDiagnostics } from './screen_diagnostics'
import { screenCaptureUnavailableMessage } from './screen_capture_support'

// #965 U18 B packet 5: the cancelled picker and the ended browser source are ordinary outcomes —
// one canonical line each, shared with the error-channel mapping below so the neutral notice
// channel and the alert channel never drift into two wordings for the same reached state.
const selectionCancelledMessage = 'Выбор источника отменён. Откройте демонстрацию снова, когда будете готовы.'
const sourceEndedMessage = 'Источник демонстрации завершён. Выберите его снова, чтобы продолжить показ.'

export function screenCancelledNotice(): string {
  return selectionCancelledMessage
}

export function screenStoppedNotice(): string {
  return sourceEndedMessage
}

export function screenFailureMessage(cause: unknown, userAgent?: string): string {
  for (let depth = 0; depth < 4 && cause instanceof ScreenPublisherOperationError && !cause.recovery; depth++) {
    cause = cause.operationCause
  }
  const name = cause instanceof Error ? cause.name : ''
  if (name === 'DeviceUnsupportedError') return screenCaptureUnavailableMessage(userAgent)
  if (name === 'AbortError') return selectionCancelledMessage
  if (name === 'NotAllowedError') return 'Браузер запретил захват экрана. Разрешите его в настройках сайта и повторите выбор источника.'
  if (name === 'NotReadableError') return 'Источник недоступен для захвата. Закройте конфликтующее приложение или выберите другой источник.'
  return 'Не удалось завершить действие с демонстрацией: браузер или сеть не вернули причину ошибки. Повторите действие или выберите другой источник.'
}

export function screenDiagnosticMessage(diagnostics: ScreenDiagnostics): string | null {
  if (diagnostics.source === 'ENDED') return sourceEndedMessage
  if (diagnostics.profileCheck?.status === 'failed') return 'Не удалось удержать выбранное качество демонстрации. Выберите качество заново или перезапустите показ.'
  if (diagnostics.audioTrack === 'ABSENT') return 'Демонстрация идёт без аудиодорожки: источник не передал звук. Голос не зависит от аудиодорожки экрана; при необходимости выберите источник со звуком.'
  if (diagnostics.adaptationReason === 'bandwidth' || diagnostics.connectionQuality === 'POOR' || diagnostics.connectionQuality === 'LOST') {
    return 'Сеть ограничивает демонстрацию. Голос имеет приоритет; проверьте соединение и обновите измерения.'
  }
  return null
}
