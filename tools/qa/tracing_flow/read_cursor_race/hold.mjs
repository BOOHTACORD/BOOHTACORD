export const messageId = request => {
  try { return request?.postDataJSON()?.message_id ?? null } catch { return null }
}

export async function holdReadCursor(page, url, baseline) {
  let release
  const deletion = new Promise(resolve => { release = resolve })
  const control = { armed: false, request: null, reply: null, release }
  await page.exposeFunction('qaBeforeCursorFetch', async witness => {
    if (!control.armed || control.request || !witness.messageId || witness.messageId === baseline) return
    control.request = witness
    await deletion
    return true
  })
  await page.exposeFunction('qaCursorFetchResult', reply => { control.reply = reply })
  await page.addInitScript(endpoint => {
    const transport = globalThis.fetch.bind(globalThis)
    globalThis.fetch = async (input, init) => {
      const url = new URL(input instanceof Request ? input.url : String(input), location.origin)
      if (url.href === endpoint && init?.method === 'PUT' && typeof init.body === 'string') {
        const { message_id: messageId } = JSON.parse(init.body)
        const traceparent = new Headers(init.headers).get('traceparent')
        const held = await globalThis.qaBeforeCursorFetch({ messageId, traceparent })
        if (held) {
          let response
          try { response = await transport(input, init) } catch (error) {
            await globalThis.qaCursorFetchResult({ status: 0 })
            throw error
          }
          const payload = await response.clone().json().catch(() => null)
          await globalThis.qaCursorFetchResult({ status: response.status, code: payload?.error?.code ?? null })
          return response
        }
      }
      return transport(input, init)
    }
  }, url)
  return control
}
