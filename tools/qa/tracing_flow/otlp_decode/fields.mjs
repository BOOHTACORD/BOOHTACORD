import { createRequire } from 'node:module'

const require = createRequire(new URL('../../../../clients/web/package.json', import.meta.url))
const { BinaryReader } = require('@bufbuild/protobuf')

// OTLP ExportTraceServiceRequest → ResourceSpans → ScopeSpans → Span.
export function* fields(bytes, number) {
  const reader = new BinaryReader(bytes)
  while (reader.pos < reader.len) {
    const [field, type] = reader.tag()
    if (field === number && type === 2) yield reader.bytes()
    else reader.skip(type)
  }
}
export function one(bytes, field) {
  return Buffer.from(fields(bytes, field).next().value ?? [])
}
