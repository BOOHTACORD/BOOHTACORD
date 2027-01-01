import { screenPreviewInitialRetryIntervalMs, screenPreviewInitialRetryLimit, screenPreviewPollIntervalMs, screenPreviewRetryDelay } from './reader_retry'
import type { ScreenPreviewHint } from './client'
import type { ScreenPreviewVisibilitySource } from './visibility'

export interface ScreenPreviewReaderState {
  hint: ScreenPreviewHint
  revision: number
  pending: number
  running: boolean
  poll: boolean
  visible: boolean
  failures: number
  initialRetries: number
  timer?: ReturnType<typeof setTimeout>
}

export function cancelScreenPreviewPoll(state: ScreenPreviewReaderState): void {
  if (state.timer !== undefined) clearTimeout(state.timer)
  state.timer = undefined
}

export function refreshScreenPreviewVisibility(
  states: Map<string, ScreenPreviewReaderState>,
  visibility: ScreenPreviewVisibilitySource,
  pump: (leaseId: string, state: ScreenPreviewReaderState) => void,
): void {
  states.forEach((state, leaseId) => {
    const visible = visibility.isVisible(leaseId)
    if (visible === state.visible) return
    state.visible = visible
    cancelScreenPreviewPoll(state)
    state.poll = true
    if (visible && !state.running) pump(leaseId, state)
  })
}

export function scheduleScreenPreviewPoll(
  leaseId: string,
  state: ScreenPreviewReaderState,
  states: Map<string, ScreenPreviewReaderState>,
  visibility: ScreenPreviewVisibilitySource,
  pump: (leaseId: string, state: ScreenPreviewReaderState) => void,
  random: () => number,
): void {
  cancelScreenPreviewPoll(state)
  const initialRetry = state.revision === 0 && state.initialRetries < screenPreviewInitialRetryLimit
  const delay = state.failures
    ? screenPreviewRetryDelay(state.failures, random)
    : initialRetry ? screenPreviewInitialRetryIntervalMs : screenPreviewPollIntervalMs
  const timer = setTimeout(() => {
    if (states.get(leaseId) !== state || state.timer !== timer) return
    state.timer = undefined
    if (!visibility.isVisible(leaseId)) { state.visible = false; state.poll = true; return }
    if (initialRetry) state.initialRetries += 1
    state.poll = true
    pump(leaseId, state)
  }, delay)
  state.timer = timer
}
