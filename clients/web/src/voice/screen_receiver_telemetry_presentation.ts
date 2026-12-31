import { screenProfile, type ScreenProfile } from './screen_profile/policy'
import type { ScreenDiagnostics } from './screen_diagnostics'
import { freshSenderAgeMs, type ReceivedScreenTelemetry, type ScreenTelemetryMetricV1 } from './screen_receiver_telemetry'

export interface SenderTelemetryRow { label: string; value: string }
export interface SenderTelemetryPresentation {
  fresh: boolean
  freshness: string | null
  rows: SenderTelemetryRow[]
  platform: string | null
}

function numberText(value: number, maximumFractionDigits = 1): string {
  return new Intl.NumberFormat('ru-RU', { maximumFractionDigits }).format(value)
}

function metricRow(label: string, metric: ScreenTelemetryMetricV1, unit: string, maximumFractionDigits = 1): SenderTelemetryRow | null {
  if (metric.value === undefined) return null
  const value = unit === 'Мбит/с' ? metric.value / 1_000_000 : metric.value
  const provenance = metric.provenance === 'configured' ? ' · задано' : ' · измерено'
  return { label, value: `${numberText(value, maximumFractionDigits)} ${unit}${provenance}` }
}

export function presentSenderTelemetry(sample: ReceivedScreenTelemetry | undefined, now = performance.now()): SenderTelemetryPresentation {
  if (!sample) return { fresh: false, freshness: null, rows: [], platform: null }
  const age = freshSenderAgeMs(sample, now)
  if (age === null) return { fresh: false, freshness: null, rows: [], platform: sample.envelope.platform }
  const envelope = sample.envelope
  const width = envelope.capture.width.value
  const height = envelope.capture.height.value
  const rows: (SenderTelemetryRow | null)[] = [
    width !== undefined && height !== undefined
      ? { label: 'Разрешение отправителя', value: `${Math.round(width)} × ${Math.round(height)} пикс. · ${envelope.capture.width.provenance === 'configured' || envelope.capture.height.provenance === 'configured' ? 'задано' : 'измерено'}` }
      : null,
    metricRow('FPS захвата отправителя', envelope.capture.fps, 'FPS'),
    metricRow('FPS кодирования отправителя', envelope.encode.fps, 'FPS'),
    metricRow('Битрейт отправителя', envelope.encode.bitrate_bps, 'Мбит/с'),
    metricRow('Потери пакетов у отправителя', envelope.transport.packet_loss_percent, '%', 2),
    metricRow('RTT отправителя', envelope.transport.rtt_ms, 'мс'),
    envelope.transport.quality_limitation_reason.value
      ? { label: 'Ограничение качества отправителя', value: envelope.transport.quality_limitation_reason.value }
      : null,
  ]
  return {
    fresh: true,
    freshness: (() => {
      const seconds = Math.max(0, Math.floor((now - sample.receivedAtMonotonicMs) / 1000))
      return seconds <= 1 ? 'Актуально только что' : `Актуально ${seconds} с назад`
    })(),
    rows: rows.filter((row): row is SenderTelemetryRow => row !== null),
    platform: envelope.platform,
  }
}

export function fpsText(value: number | null | undefined): string {
  return typeof value === 'number' && value >= 0 && value <= 240 ? numberText(value) + ' FPS' : 'Нет данных'
}

function measuredValue(metric?: ScreenTelemetryMetricV1): number | undefined {
  return metric?.availability === 'measured' && metric.provenance === 'sender_measured' ? metric.value : undefined
}

export function freshLocalLayer(diagnostics: ScreenDiagnostics | undefined, now: number) {
  const age = now - (diagnostics?.sampledAt ?? NaN)
  if (!diagnostics || !(age >= 0 && age <= 10000) || diagnostics.source !== 'ACTIVE' || diagnostics.collectionState !== 'active') return
  return diagnostics.selectedLayer
}

export function captureSummary(profileId?: string, sample?: ReceivedScreenTelemetry, monotonicNow = performance.now(),
  diagnostics?: ScreenDiagnostics, now = Date.now()): SenderTelemetryRow[] {
  const requested = profileId && /^P(720|1080|1440)_(15|30|60)$/.test(profileId)
    ? screenProfile(profileId as ScreenProfile) : null
  const local = freshLocalLayer(diagnostics, now)
  const envelope = sample && freshSenderAgeMs(sample, monotonicNow) !== null ? sample.envelope : undefined
  const width = local?.captureWidth ?? measuredValue(envelope?.capture.width)
  const height = local?.captureHeight ?? measuredValue(envelope?.capture.height)
  const captured = local?.capturedFramesPerSecond ?? measuredValue(envelope?.capture.fps)
  const sourceAge = now - (local?.captureTimestamp ?? now)
  const fps = fpsText(captured)
  return [
    { label: 'Требуемый захват', value: requested ? requested.width + ' × ' + requested.height + ' · ' + fpsText(requested.frameRate) : 'Нет данных' },
    { label: 'Фактический захват', value: sourceAge < 0 || sourceAge > 10000 || fps === 'Нет данных'
      ? 'Нет данных' : width && height ? width + ' × ' + height + ' · ' + fps : 'Нет данных о размере · ' + fps },
    { label: 'Кодируется', value: fpsText(local?.framesPerSecond ?? measuredValue(envelope?.encode.fps)) },
    { label: 'Отправлено', value: fpsText(local?.sentFramesPerSecond ?? measuredValue(envelope?.encode.sent_fps)) },
  ]
}

export function measurementDetails(rows: SenderTelemetryRow[], age?: number, windowMs?: number | null, stale = false) {
  const missing = rows.slice(1).filter(row => row.value.startsWith('Нет данных')).map(row => row.label)
  const details: SenderTelemetryRow[] = []
  if (age !== undefined && age >= 0) details.push({ label: 'Возраст измерения', value: numberText(age / 1000) + ' с' })
  if (windowMs) details.push({ label: 'Окно измерения', value: numberText(windowMs) + ' мс' })
  if (missing.length) details.push({ label: missing.join(', '), value: stale
    ? 'Измерение устарело' : 'Нет сопоставимых данных источника или счётчиков за интервал' })
  return details
}
