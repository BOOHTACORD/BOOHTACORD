// Issue #965 U18 B packet 1: the typed inspection outcome shared by the voice-closure client and
// the Status leaf. This is presentation mapping only — the server owns the closure phases, nothing
// here advances, proves or short-circuits a transition, and no message turns a pending or unknown
// state into a success or claims a media disconnect the server has not confirmed.

export type ClosurePhase = 'open' | 'revoke_pending' | 'room_empty' | 'finalized'

/** One measured server state of a voice closure, validated at the client's raw-data boundary. */
export interface ClosureInspection {
  phase: ClosurePhase
  admissionClosed: boolean
  pendingRevocations: number
  roomEmpty: boolean | null
  checkedAt: string
  detail?: 'sfu_unavailable'
}

/** Why the latest check could not confirm the state; every kind keeps one honest user meaning. */
export type ClosureFailureKind = 'denied' | 'unavailable' | 'unreachable' | 'timeout' | 'cancelled' | 'unconfirmed'

export type ClosureOutcome =
  | { ok: true; inspection: ClosureInspection }
  | { ok: false; failure: ClosureFailureKind }

// Issue #965 U18 B packet-2 follow-up (identity fence): the scoped measurement result as the Status
// leaf reports it to its owner — the account identity the inspection was made under, the inspected
// channel and the validated inspection, or null when the leaf has no current measurement (context
// change, unmount). Display-only reconciliation input for the parent form; never a transition input
// — the server owns the phases and the leaf owns the lifecycle, so a measurement never retires
// another account's or another channel's pending proof.
export interface MeasuredClosure { accountId?: string; channelId: string; inspection: ClosureInspection }

// The main line names the object, the achieved state and the limit of the promise: a confirmed
// finalization is the authoritative owner's fact alone, an empty room stays a server report, and a
// closed admission keeps the disconnection explicitly unfinished until the server confirms it.
export function closureSummary(inspection: ClosureInspection): string {
  if (inspection.phase === 'finalized') return 'Завершение закрытия голосовой комнаты подтверждено сервером.'
  if (inspection.phase === 'room_empty') return 'Комната пуста по данным сервера. Окончательное удаление ещё не подтверждено.'
  if (inspection.admissionClosed) return 'Вход в голосовую комнату закрыт. Отключаем текущих участников — окончание отключения ещё ожидается.'
  return 'Вход в голосовую комнату открыт. Комната не закрывается.'
}

// One honest meaning per failed check: a denial never invites a blind retry, a service, connection
// or timeout failure only postpones the check, and an unconfirmable answer stays unconfirmed.
export function closureFailureMessage(kind: ClosureFailureKind): string {
  switch (kind) {
    case 'denied': return 'Нет доступа к проверке состояния закрытия. Завершение не подтверждено.'
    case 'unavailable': return 'Состояние закрытия недоступно. Завершение не подтверждено. Сервис временно не отвечает — повторите проверку.'
    case 'unreachable': return 'Нет соединения с сервером. Состояние закрытия не подтверждено — повторите проверку.'
    case 'timeout': return 'Сервер не ответил вовремя. Состояние закрытия не подтверждено — повторите проверку.'
    case 'cancelled': return 'Проверка состояния закрытия отменена.'
    case 'unconfirmed': return 'Сервер не подтвердил состояние закрытия.'
  }
}

// The single honest status line: a held check, stale prior evidence named as previous, an unknown
// outcome, or the measured state itself. It changes only on those transitions, never on a clock
// tick, so the live region announces each state once instead of spamming while polling.
export function closureStatusLine(busy: boolean, inspection: ClosureInspection | null, failure: ClosureFailureKind | null): string {
  if (busy) return inspection ? 'Обновляем проверку; показан предыдущий результат.' : 'Проверяем состояние закрытия голосовой комнаты…'
  if (failure && inspection) return 'Не удалось проверить, завершено ли отключение. Показан предыдущий результат.'
  if (failure) return 'Не удалось проверить, завершено ли отключение.'
  return inspection ? closureSummary(inspection) : ''
}