import { expect, it } from 'vitest'
import { FLOW_FIELDS, GRAFANA_DASHBOARD_UID, PRIVATE_MARKER, TEMPO_DATASOURCE_TYPE, TEMPO_DATASOURCE_UID, dashboardOk, datasourceOk, grafanaEndpoint, inspectTrace, traceProxyUrl } from './grafana'
const expected: Record<string, string | number> = { 'app.flow.id': 'a'.repeat(32), 'app.flow.name': 'message.send', 'app.flow.record': 'terminal', 'app.flow.attempt': 2, 'app.flow.outcome': 'success', 'app.visit.id': 'b'.repeat(32) }
const stale = 'c'.repeat(32)
const attr = (key: string, value: string | number) => ({ key, value: typeof value === 'number' ? { intValue: String(value) } : { stringValue: value } })
const span = (changes: Record<string, string | number> = {}, missing: string[] = []) => ({ attributes: FLOW_FIELDS.filter(field => !missing.includes(field)).map(field => attr(field, field in changes ? changes[field] : expected[field])) })
const batches = (...spans: unknown[]) => ({ batches: [{ resourceSpans: [{ scopeSpans: [{ spans }] }] }] })
const bare = (...spans: unknown[]) => ({ resourceSpans: [{ scopeSpans: [{ spans }] }] })
const inspect = (payload: unknown, forbidden: string[] = [], record: Record<string, unknown> = expected) => inspectTrace(payload, JSON.stringify(payload), record, forbidden)

it('accepts only the strict loopback endpoint and skips when unset', () => {
 expect(grafanaEndpoint(undefined)).toBeNull()
 expect(grafanaEndpoint('')).toBeNull()
 expect(grafanaEndpoint('http://127.0.0.1:3000')).toBe('http://127.0.0.1:3000')
 expect(grafanaEndpoint('http://127.0.0.1:3000/')).toBe('http://127.0.0.1:3000')
})
it('rejects unsafe endpoints without echoing them', () => {
 const unsafe = ['https://127.0.0.1:3000', 'http://localhost:3000', 'http://10.0.0.5:3000', 'http://127.0.0.1', 'http://127.0.0.1:0', 'http://127.0.0.1:3000/x', 'http://127.0.0.1:3000/?q=1', 'http://127.0.0.1:3000#f', 'http://user:pass@127.0.0.1:3000']
 for (const bad of unsafe) {
  let message = ''
  try { grafanaEndpoint(bad) } catch (error) { message = (error as Error).message }
  expect(message, 'unsafe endpoint was accepted').not.toBe('')
  expect(message).not.toContain(bad)
  expect(message).not.toContain('pass')
 }
})
it('pins the provisioned dashboard, datasource and field contract', () => {
 expect([GRAFANA_DASHBOARD_UID, TEMPO_DATASOURCE_UID, TEMPO_DATASOURCE_TYPE, PRIVATE_MARKER]).toEqual(['boohtacord-traces', 'boohtacord_tempo', 'tempo', 'private-synthetic-message'])
 expect(FLOW_FIELDS).toEqual(['app.flow.id', 'app.flow.name', 'app.flow.record', 'app.flow.attempt', 'app.flow.outcome', 'app.visit.id'])
 expect(dashboardOk({ dashboard: { uid: GRAFANA_DASHBOARD_UID, panels: [{ id: 1 }] } })).toBe(true)
 expect(dashboardOk({ dashboard: { uid: 'other', panels: [{ id: 1 }] } })).toBe(false)
 expect(dashboardOk({ dashboard: { uid: GRAFANA_DASHBOARD_UID, panels: [] } })).toBe(false)
 expect(dashboardOk(null)).toBe(false)
 expect(datasourceOk({ uid: TEMPO_DATASOURCE_UID, type: TEMPO_DATASOURCE_TYPE }, TEMPO_DATASOURCE_UID, TEMPO_DATASOURCE_TYPE)).toBe(true)
 expect(datasourceOk({ uid: TEMPO_DATASOURCE_UID, type: 'prometheus' }, TEMPO_DATASOURCE_UID, TEMPO_DATASOURCE_TYPE)).toBe(false)
 expect(datasourceOk({ uid: 'x', type: 'tempo' }, TEMPO_DATASOURCE_UID, TEMPO_DATASOURCE_TYPE)).toBe(false)
 expect(datasourceOk(null, TEMPO_DATASOURCE_UID, TEMPO_DATASOURCE_TYPE)).toBe(false)
})
it('builds the exact trace proxy URL and refuses malformed trace ids', () => {
 const id = 'd'.repeat(32)
 expect(traceProxyUrl('http://127.0.0.1:3000', id)).toBe('http://127.0.0.1:3000/api/datasources/proxy/uid/boohtacord_tempo/api/traces/' + id)
 expect(() => traceProxyUrl('http://127.0.0.1:3000', '')).toThrow()
 for (const bad of ['abc', id + 'x', id + '/../admin']) {
  let message = ''
  try { traceProxyUrl('http://127.0.0.1:3000', bad) } catch (error) { message = (error as Error).message }
  expect(message, 'malformed trace id was accepted').not.toBe('')
  expect(message).not.toContain(bad)
 }
})
it('verifies a single matching span in batches or bare resourceSpans payloads', () => {
 expect(inspect(batches(span()))).toMatchObject({ ok: true, reason: 'ok' })
 expect(inspect(bare(span()))).toMatchObject({ ok: true, reason: 'ok' })
 expect(inspect(batches(span(), span({ 'app.flow.name': 'screen.view' })))).toMatchObject({ ok: true, reason: 'ok' })
})
it('accepts numeric intValue encodings of the attempt attribute', () => {
 const numeric = { batches: [{ resourceSpans: [{ scopeSpans: [{ spans: [{ attributes: FLOW_FIELDS.map(field => field === 'app.flow.attempt' ? { key: field, value: { intValue: expected[field] as number } } : attr(field, expected[field])) }] }] }] }] }
 expect(inspect(numeric)).toMatchObject({ ok: true, reason: 'ok' })
})
it('refuses more than one matching span', () => {
 expect(inspect(batches(span(), span()))).toMatchObject({ ok: false, reason: 'multiple-matches' })
})
it('refuses wrong attempt, wrong visit or missing attribute values', () => {
 expect(inspect(batches(span({ 'app.flow.attempt': 1 })))).toMatchObject({ ok: false, reason: 'no-match' })
 expect(inspect(batches(span({ 'app.visit.id': 'e'.repeat(32) })))).toMatchObject({ ok: false, reason: 'no-match' })
 expect(inspect(batches(span({}, ['app.visit.id'])))).toMatchObject({ ok: false, reason: 'no-match' })
 expect(inspect(batches(span({}, FLOW_FIELDS)))).toMatchObject({ ok: false, reason: 'no-match' })
})
it('never combines attribute values across spans', () => {
 const split = [{ attributes: FLOW_FIELDS.filter(field => field !== 'app.visit.id').map(field => attr(field, expected[field])) }, { attributes: [attr('app.visit.id', expected['app.visit.id'])] }]
 expect(inspect(batches(...split))).toMatchObject({ ok: false, reason: 'no-match' })
})
it('rejects private markers or stale flow ids anywhere in the payload', () => {
 expect(inspect(batches(span(), span({ 'app.flow.id': stale })), [stale])).toMatchObject({ ok: false, reason: 'privacy-leak' })
 expect(inspect(batches(span({ 'app.flow.outcome': PRIVATE_MARKER })), [PRIVATE_MARKER])).toMatchObject({ ok: false, reason: 'privacy-leak' })
 expect(inspectTrace(batches(span()), JSON.stringify(batches(span())) + PRIVATE_MARKER, expected, [PRIVATE_MARKER])).toMatchObject({ ok: false, reason: 'privacy-leak' })
})
it('fails unparseable payloads and incomplete expected records', () => {
 expect(inspectTrace(null, 'not-json', expected, [])).toMatchObject({ ok: false, reason: 'invalid-payload' })
 expect(inspectTrace(null, 'null', expected, [])).toMatchObject({ ok: false, reason: 'invalid-payload' })
 expect(inspect(batches(span()), [], { ...expected, 'app.flow.attempt': undefined })).toMatchObject({ ok: false, reason: 'incomplete-record' })
})