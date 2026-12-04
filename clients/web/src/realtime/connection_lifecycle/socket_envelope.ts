import { NewRealtimeEnvelopeError, parseRealtimeEvent, type RealtimeEvent } from '../realtime_client'

export class MalformedRealtimeEnvelope extends Error {}

export function parseSocketEnvelope(raw: unknown): RealtimeEvent {
  try {
    if (typeof raw !== 'string') throw new MalformedRealtimeEnvelope('Некорректное realtime-событие.')
    const source: unknown = JSON.parse(raw)
    if (!source || typeof source !== 'object' || Array.isArray(source)) throw new MalformedRealtimeEnvelope('Некорректное realtime-событие.')
    return parseRealtimeEvent(source)
  } catch (cause) {
    if (cause instanceof NewRealtimeEnvelopeError || cause instanceof SyntaxError) throw new MalformedRealtimeEnvelope('Некорректное realtime-событие.')
    throw cause
  }
}
