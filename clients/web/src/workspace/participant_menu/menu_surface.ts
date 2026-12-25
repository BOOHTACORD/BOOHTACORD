// Surface-local leaf for the reusable participant context menu (issue #963 U09 B). Command
// eligibility and invocation-time drift stay owned by workspace/participant_actions; this leaf
// adds only the anchored opening snapshot, the surface tab geometry, the focus return and the
// scoped presentation strings. It mints no store and copies no profile, volume or voice state.
import type { ParticipantActionAuthority, ParticipantActionCommand, ParticipantActionRefusal } from '../participant_actions/types'
import type { ParticipantVolumeRef } from '../../voice/participant_volume/types'

/** Pointer (clientX/clientY) or keyboard (anchorRect) opening anchor plus the element Escape
 * returns focus to — the initiator stays the composition's row or trailing trigger. */
export interface ParticipantMenuAnchor { x: number; y: number; anchorRect: DOMRect | null; initiator: HTMLElement | null }
export interface ParticipantMenuState extends ParticipantMenuAnchor { captured: ParticipantActionAuthority }
/** The verified target identity a command owner receives; owners never re-resolve a live row. */
export interface ParticipantMenuTargetRef { accountID: string; userID: string | null; sessionID: string | null; channelID: string | null }

function copyVolumeRef(ref: ParticipantVolumeRef | null): ParticipantVolumeRef | null {
  if (ref === null || typeof ref === 'string') return ref
  return { ...ref }
}

/** The opening snapshot is an explicit deep copy of the known authority shape: the live authority
 * (possibly a Vue reactive proxy, which structuredClone rejects) keeps moving, the open menu never does. */
export function captureOpeningAuthority(authority: ParticipantActionAuthority): ParticipantActionAuthority {
  return {
    actor: { ...authority.actor },
    target: { ...authority.target },
    room: { ...authority.room },
    voice: { captured: copyVolumeRef(authority.voice.captured), current: copyVolumeRef(authority.voice.current) },
    screens: authority.screens.map((screen) => ({ ...screen })),
    kickPending: authority.kickPending,
  }
}

const STOP_SELECTOR = 'button:not([disabled]), input[type="range"]:not([disabled])'
const PAGE_FOCUS_SELECTOR = 'button:not([disabled]), a[href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'

function pageTabbable(): HTMLElement[] {
  return [...document.querySelectorAll<HTMLElement>(PAGE_FOCUS_SELECTOR)]
    .filter((element) => element.getClientRects().length > 0 && element.getAttribute('tabindex') !== '-1')
}

/** In-surface Tab order: every enabled control in DOM order (menu items, slider, mute, reset). */
export function surfaceStops(surface: HTMLElement): HTMLElement[] {
  return [...surface.querySelectorAll<HTMLElement>(STOP_SELECTOR)].filter((element) => element.getClientRects().length > 0)
}

/** The natural page tab stop outside the surface, so a boundary Tab hands focus over instead of
 * trapping it or hijacking the next external target. */
export function outsideNeighbor(surface: HTMLElement, backwards: boolean): HTMLElement | null {
  const all = pageTabbable()
  const position = all.findIndex((element) => surface.contains(element))
  if (position < 0) return null
  const candidates = backwards ? all.slice(0, position).reverse() : all.slice(position + 1)
  return candidates.find((element) => !surface.contains(element)) ?? null
}

export function focusInitiator(initiator: HTMLElement | null): void {
  if (initiator?.isConnected && initiator.getClientRects().length > 0) initiator.focus({ preventScroll: true })
}

const LABELS: Record<ParticipantActionCommand, string> = {
  'open-profile': 'Открыть профиль',
  'open-dm': 'Написать сообщение',
  'watch-screen': 'Смотреть экран',
  'set-volume': 'Установить громкость',
  'restore-volume': 'Вернуть звук',
  'reset-volume': 'Сбросить 100%',
  'kick-voice': 'Отключить от голоса...',
}
export function menuLabel(command: ParticipantActionCommand): string { return LABELS[command] }

export const PENDING_MESSAGE = 'Отключаем участника…'
/** The cold-directory handshake's waiting state: the menu is open and honest, the existing
 * directory owner's identity lookup for the target is still in flight (issue #963 U09 B
 * profile follow-up) — a ready-or-pending state, never a dead control. */
export const VERIFICATION_PENDING_MESSAGE = 'Подтверждаем участника…'

const REFUSAL_MESSAGES: Record<ParticipantActionRefusal, string> = {
  'actor-unverified': 'Учётная запись не подтверждена — команда не выполнена.',
  'self-target': 'Действие недоступно для собственного профиля.',
  'unverified-target': 'Участник не подтверждён — команда не выполнена.',
  'verification-pending': 'Участник ещё не подтверждён — команда не выполнена.',
  'viewer-not-administrator': 'Недостаточно прав для этого действия.',
  'target-contradiction': 'Данные участника противоречат друг другу — команда не выполнена.',
  'target-not-in-active-room': 'Участник вне текущего голосового канала — команда не выполнена.',
  'room-contradiction': 'Состояние голосового канала неполное — команда не выполнена.',
  'no-watchable-source': 'Нет доступного экрана для просмотра.',
  'voice-token-unavailable': 'Настройка громкости недоступна.',
  'voice-token-stale': 'Данные громкости устарели — измените значение заново.',
  'attempt-pending': 'Действие уже выполняется.',
  'account-changed': 'Учётная запись изменилась — команда не выполнена.',
  'role-changed': 'Полномочия изменились — команда не выполнена.',
  'target-changed': 'Участник изменился — команда не выполнена.',
  'session-changed': 'Подключение участника изменилось — команда не выполнена.',
  'room-changed': 'Голосовой канал изменился — команда не выполнена.',
  'source-changed': 'Источник экрана изменился — команда не выполнена.',
}
export function refusalMessage(refusal: ParticipantActionRefusal): string { return REFUSAL_MESSAGES[refusal] }