import { context, SpanKind, SpanStatusCode, trace, type Span, type Tracer } from '@opentelemetry/api'
import { apiBaseUrl } from '../config/runtime'
import { ActionScope, activeAction, type Outcome } from './action_scope/scope'
import { telemetrySession } from './action_scope/session'
import { actionHeaders, acceptSessionResponse, requestClientHeaders } from './action_scope/http_context'
import { failureOutcome } from './action_scope/failure'
import { routinePresenceRequest, traceRoutineRequest } from './routine_request'
import { safeMethod, shouldTrace } from './request_filter'

export type OperationName = 'voice.join' | 'voice.leave' | 'voice.reconnect' | 'realtime.connect' | 'realtime.reconnect' | 'screen.share.start' | 'screen.share.stop' | 'screen.view'
export type RealtimeTrigger = 'network' | 'upgrade_timeout' | 'ready_timeout' | 'socket_error' | 'socket_close' | 'heartbeat_silence' | 'offline' | 'resume_recovery' | 'malformed_envelope' | 'processing_error' | 'manual_reconnect'

export function createTracedFetch(tracer: Tracer, transport: typeof fetch): typeof fetch {
  return async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
    if (!shouldTrace(input)) {
      const snapshot = telemetrySession.snapshot()
      const response = await transport(input, init)
      if (String(input) === `${apiBaseUrl}/auth/session`) acceptSessionResponse(response, snapshot)
      return response
    }
    const owner = telemetrySession.snapshot()
    const method = safeMethod(init?.method ?? (input instanceof Request ? input.method : 'GET'))
    const headers = requestClientHeaders(owner, init?.headers ?? (input instanceof Request ? input.headers : undefined))
    if (!activeAction() && routinePresenceRequest(input, method)) {
      const response = await traceRoutineRequest(tracer, () => transport(input, { ...init, headers }), method)
      acceptSessionResponse(response, owner)
      return response
    }
    const span = tracer.startSpan('api.request', { kind: SpanKind.CLIENT })
    span.setAttribute('http.request.method', method)
    actionHeaders(span, headers)
    const context = span.spanContext()
    if (context.traceId !== '00000000000000000000000000000000') {
      headers.set('traceparent', `00-${context.traceId}-${context.spanId}-${(context.traceFlags & 1) ? '01' : '00'}`)
      if (context.traceState) headers.set('tracestate', context.traceState.serialize())
    }
    try {
      const response = await transport(input, { ...init, headers })
      acceptSessionResponse(response, owner)
      span.setAttribute('http.response.status_code', response.status)
      if (response.status >= 500) span.setStatus({ code: SpanStatusCode.ERROR })
      return response
    } catch (cause) {
      span.setStatus({ code: SpanStatusCode.ERROR })
      throw cause
    } finally {
      span.end()
    }
  }
}

export interface FlowRetryOwner { scope?: ActionScope }
export async function traceOperation<T>(tracer: Tracer, name: OperationName, action: (within: <R>(call: () => R) => R) => Promise<T>, retryOwner?: FlowRetryOwner): Promise<T> {
  const previous = retryOwner?.scope
  const actionScope = previous?.name === name ? previous.retry() : new ActionScope(name, tracer)
  if (retryOwner) retryOwner.scope = actionScope
  const span = actionScope.span
  const within = <R>(call: () => R): R => actionScope.within(call)
  span.addEvent(`app.client.${name}.started`)
  try {
    const result = await within(() => action(within))
    span.addEvent(`app.client.${name}.completed`)
    actionScope.finish('success')
    return result
  } catch (cause) {
    span.addEvent(`app.client.${name}.failed`)
    const failure=failureOutcome(cause)
    actionScope.finish(failure.outcome,failure.reason)
    throw cause
  } finally {
    actionScope.finish('failed')
  }
}
export const tracedFetch: typeof fetch = (input, init) => createTracedFetch(trace.getTracer('boohtacord/web'), globalThis.fetch)(input, init)
export const tracedOperation = <T>(name: OperationName, action: (within: <R>(call: () => R) => R) => Promise<T>, retryOwner?: FlowRetryOwner): Promise<T> => traceOperation(trace.getTracer('boohtacord/web'), name, action, retryOwner)
const operations=new WeakMap<Span,ActionScope>()
export function startTracedOperation(name: OperationName, previous?: ActionScope): Span {
  const scope=previous?.name===name?previous.retry():new ActionScope(name),span=scope.span
  operations.set(span,scope)
  span.addEvent(`app.client.${name}.started`)
  return span
}

export function endTracedOperation(span: Span, name: OperationName, failed = false): void {
  if (failed) span.setStatus({ code: SpanStatusCode.ERROR })
  span.addEvent(`app.client.${name}.${failed ? 'failed' : 'completed'}`)
  const scope=operations.get(span)
  if(scope){scope.step(failed?'connect':'ready');scope.finish(failed?'failed':'success',failed?'network':'none');operations.delete(span)}
  else span.end()
}

export function cancelTracedOperation(span:Span, reason = 'none'):void {const scope=operations.get(span);scope?.finish('cancelled', reason);operations.delete(span);if(!scope)span.end()}
export function startTracedCompletion(name: OperationName, trigger?: RealtimeTrigger, previous?: ActionScope): { scope: ActionScope; finish: (result?: boolean | { outcome: Outcome; reason: string }) => void; cancel:(reason?: string)=>void; fields:Record<string,string>;traceparent?: string; tracestate?: string } {
  const span = startTracedOperation(name, previous)
  if (trigger) span.setAttribute('app.realtime.trigger', trigger)
  const current = span.spanContext()
  const traceparent = current.traceId === '00000000000000000000000000000000' ? undefined : `00-${current.traceId}-${current.spanId}-${(current.traceFlags & 1) ? '01' : '00'}`
  let ended = false
  const finish = (result: boolean | { outcome: Outcome; reason: string } = false) => {
    if (ended) return
    ended = true
    if (typeof result === 'boolean') {
      endTracedOperation(span, name, result)
      return
    }
    span.addEvent(`app.client.${name}.failed`)
    const scope = operations.get(span)
    if (scope) {
      scope.step('connect')
      scope.finish(result.outcome, result.reason)
      operations.delete(span)
    } else span.end()
  }
  const fields:Record<string,string>={},owner=operations.get(span)
  if(owner?.snapshot.binding){
    fields.telemetry_session=owner.snapshot.binding;fields.visit=owner.snapshot.visit;fields.flow=owner.id;
    fields.flow_name=owner.name;fields.attempt=String(owner.attempt)
  }
  return { scope:owner!,finish,cancel:(reason)=>{if(!ended){ended=true;cancelTracedOperation(span, reason)}},fields, traceparent, tracestate: current.traceState?.serialize() }
}
