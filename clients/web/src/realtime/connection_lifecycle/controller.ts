import { createSessionRecovery } from './session_recovery'
import { createRealtimeActivityReporter } from '../system_activity/realtime_reporter'
import { defineStore } from 'pinia'
import { ref } from 'vue'
import { realtimeTraceURL, realtimeURL } from '../realtime_client'
import { createRealtimeDelivery, type EventHandler } from '../realtime_event_delivery'
import { createCoalescedDelivery } from '../hint_batch/controller'
import { createReconnectSchedule } from '../reconnect_schedule/controller'
import type { RealtimeConnectOptions, RealtimeSocket, RealtimeSocketFactory } from '../realtime_connection_types'
import type { RealtimeTrigger } from '../../telemetry/client_tracing'
import { createSocketAttempt, createProtocolFallback } from '../socket_attempt'
import { MalformedRealtimeEnvelope, parseSocketEnvelope } from './socket_envelope'
import { createDeliveryFailure } from './delivery_failure'
import { RealtimeFlowAttempts } from './attempt_flow'
export type { RealtimeConnectOptions, RealtimeSocket, RealtimeSocketFactory } from '../realtime_connection_types'
export type RealtimeState = 'IDLE' | 'CONNECTING' | 'CONNECTED' | 'DISCONNECTED' | 'ERROR'
export const useRealtimeStore = defineStore('realtime', () => {
  const state = ref<RealtimeState>('IDLE')
  const error = ref<string | null>(null)
  let socket: RealtimeSocket | null = null
  let stopSchedule = () => {}
  let active = false, generation = 0
  let delivery: Pick<ReturnType<typeof createRealtimeDelivery>, 'accept' | 'abort' | 'cursor' | 'disconnected' | 'reset'> | null = null
  let pendingConnection: ((reason?: string) => void) | null = null, retryNow: (() => void) | null = null
  let pendingFailure: ((reason: RealtimeTrigger) => void) | null = null
  let endSocketAttempt = () => {}, cancelSession = () => {}
  let suspendSessions: () => (() => void) | undefined = () => undefined
  const flows = new RealtimeFlowAttempts()
  const activity = createRealtimeActivityReporter()
  function connect(onEvent: EventHandler, factory?: RealtimeSocketFactory, url?: string, options: RealtimeConnectOptions = {}): void {
    if (active) return
    active = true
    const ownGeneration = ++generation, attempt = createSocketAttempt(options), protocol = factory ? null : createProtocolFallback(); let attemptNumber = 0
    endSocketAttempt = attempt.end
    const retry = createReconnectSchedule(open, options.random); stopSchedule = retry.stop
    state.value = 'CONNECTING'; error.value = null
    const failure = createDeliveryFailure(() => ownGeneration === generation, error, state, reason => { if (socket) fail(socket, reason) })
    delivery = options.onHintBatch ? createCoalescedDelivery(onEvent, options.onRecovery, failure, options.onHintBatch) : createRealtimeDelivery(onEvent, options.onRecovery, failure)
    function schedule(): void {
      if (active && ownGeneration === generation) retry.schedule()
    }
    const sessions = createSessionRecovery(options.checkSession, () => { disconnect(); options.onSessionExpired?.() }, schedule)
    cancelSession = sessions.cancel
    function checkAndRetry(failedAttempt: number): Promise<void> { return sessions.check(() => active && ownGeneration === generation && failedAttempt === attemptNumber) }
    // The lease lives in session recovery: a newer suspension replaces it and a stale release
    // stays inert. The release only resumes this generation's recovery and rechecks a missing socket.
    suspendSessions = () => {
      retry.stop()
      return sessions.suspend(() => {
        if (!active || ownGeneration !== generation) return
        if (socket === null) void checkAndRetry(attemptNumber)
      })
    }
    function fail(current: RealtimeSocket, reason: RealtimeTrigger = 'network'): void {
      if (!active || socket !== current || ownGeneration !== generation) return
      pendingFailure?.(reason)
      flows.trigger = reason; flows.disrupted()
      socket = null; attempt.end(); protocol?.failed(current)
      delivery?.disconnected()
      state.value = 'DISCONNECTED'
      error.value ??= 'Realtime-СЃРѕРµРґРёРЅРµРЅРёРµ РЅРµРґРѕСЃС‚СѓРїРЅРѕ. РџРѕРІС‚РѕСЂСЏРµРј РїРѕРґРєР»СЋС‡РµРЅРёРµ.'
      current.close()
      void checkAndRetry(attemptNumber)
    }
    function open(): void {
      if (!active || ownGeneration !== generation || socket) return
      attemptNumber++; attempt.begin()
      const { scope,finish,cancel,fields, traceparent, tracestate } = flows.begin(retry.attempt())
      pendingConnection = cancel
      pendingFailure = (reason) => finish({ outcome: 'failed', reason })
      state.value = 'CONNECTING'
      let current: RealtimeSocket
      try {
        const { url: target, confirmed } = activity.target(url ?? realtimeURL())
        const after = delivery?.cursor()
        current = (factory ?? protocol!.open)(realtimeTraceURL(after ? `${target}${target.includes('?') ? '&' : '?'}after=${encodeURIComponent(after)}` : target, traceparent, tracestate,fields))
        activity.attach(current, confirmed)
      } catch (cause) {
        attempt.end(); finish(true); flows.trigger = 'network'
        error.value = cause instanceof Error ? cause.message : 'Realtime-СЃРѕРµРґРёРЅРµРЅРёРµ РЅРµРґРѕСЃС‚СѓРїРЅРѕ.'
        state.value = 'DISCONNECTED'
        schedule()
        return
      }
      let opened = false
      socket = current; attempt.watch(current, (reason) => fail(current, reason)); attempt.arm(() => { const reason = opened ? 'ready_timeout' : 'upgrade_timeout'; finish({ outcome: 'timeout', reason }); fail(current, reason) })
      current.onopen = () => { if (socket === current) { opened = true; protocol?.connected(current) } }
      current.onmessage = (message) => {
        if (socket !== current) return
        try { const event = parseSocketEnvelope(message.data); if (!attempt.observe(event.kind)) { fail(current, 'malformed_envelope'); return }
          if (event.kind === 'connection.heartbeat') return
          if (event.kind === 'connection.ready') {state.value = 'CONNECTED';error.value = null;attempt.ready();const duration = flows.duration();if(duration !== undefined)scope.span.setAttribute('app.realtime.recovery.duration_ms',duration);finish();retry.ready();flows.ready()}
          delivery?.accept(event)
        } catch (cause) { if (cause instanceof MalformedRealtimeEnvelope) { delivery?.abort(cause); return }
          error.value = cause instanceof Error ? cause.message : 'РќРµРєРѕСЂСЂРµРєС‚РЅРѕРµ realtime-СЃРѕР±С‹С‚РёРµ.'
          state.value = 'ERROR'
        }
      }
      current.onerror = () => { finish({ outcome: 'failed', reason: 'socket_error' }); fail(current, 'socket_error') }
      current.onclose = () => { finish({ outcome: 'failed', reason: 'socket_close' }); fail(current, 'socket_close') }
    }
    retryNow = () => {
      if (!active || ownGeneration !== generation || sessions.isSuspended()) return
      retry.stop(); cancelSession()
      pendingConnection?.('manual_reconnect'); pendingConnection = null
      flows.trigger = 'manual_reconnect'; flows.disrupted()
      const current = socket
      socket = null; attempt.end()
      current?.close()
      delivery?.disconnected()
      open()
    }
    open()
  }
  function disconnect(): void {
    active = false; cancelSession(); endSocketAttempt(); endSocketAttempt = () => {}
    suspendSessions = () => undefined
    flows.reset()
    generation++; stopSchedule()
    delivery?.reset(); delivery = null
    const current = socket
    socket = null
    pendingConnection?.(); pendingConnection = null
    pendingFailure = null
    retryNow = null
    if (current) { current.onclose = null; current.onerror = null; current.onmessage = null; current.onopen = null; current.close() }
    state.value = 'DISCONNECTED'
    error.value = null
  }
  return { connect, disconnect, reconnect: () => retryNow?.(), suspendSessionCheck: () => active ? suspendSessions() : undefined, reportActivity: () => activity.report(socket, state.value === 'CONNECTED'), reportInactive: () => activity.inactive(socket, state.value === 'CONNECTED'), setConfirmedActivity: activity.setEnabled, error, state }
})
