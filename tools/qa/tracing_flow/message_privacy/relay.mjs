// The only collected data are bounded synthetic QA batches in memory.
// Never include a request, cookie or canary in an assertion message.
export function observeRelay(page, origin) {
  const batches = []
  let invalid = false
  page.on('response', response => {
    if (response.url() !== origin + '/api/v1/telemetry/traces' || response.status() !== 202) return
    const bytes = response.request().postDataBuffer()
    if (!bytes || bytes.length > 2097152 || batches.length >= 24) invalid = true
    else batches.push(bytes)
  })

  function covers(value) {
    const [, traceID, spanID] = value.split('-')
    return batches.some(bytes =>
      bytes.includes(Buffer.from(traceID, 'hex')) && bytes.includes(Buffer.from(spanID, 'hex')))
  }

  async function check(values) {
    const cookies = await page.context().cookies(origin)
    const secrets = [...values, ...cookies.filter(cookie => cookie.httpOnly).map(cookie => cookie.value)]
    if (invalid || !batches.length || secrets.some(value => typeof value !== 'string' || !value)) {
      throw new Error('incomplete privacy sample')
    }
    if (batches.some(bytes => secrets.some(value => bytes.includes(Buffer.from(value))))) {
      throw new Error('private telemetry')
    }
  }

  return { covers, check }
}
