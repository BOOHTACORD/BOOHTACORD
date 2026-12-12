import { once } from 'node:events'
import { createServer } from 'node:http'

export const A = '1'.repeat(32)
export const B = '2'.repeat(32)
const relay = '/api/v1/telemetry/traces'
const bodyLimit = 262144

export async function originFixture(script) {
  const posts = []
  let pending = null
  let overflow = false
  const root = '<!doctype html><meta charset="utf-8"><script defer src="/fixture.js"></script>'
  const server = createServer(async (req, res) => {
    const host = (req.headers.host ?? '').split(':')[0]
    const subject = host === 'localhost' ? 'a' : host === '127.0.0.1' ? 'b' : null
    if (!subject) { res.writeHead(421).end(); return }
    if (req.method === 'GET' && req.url === '/') {
      res.writeHead(200, {
        'Content-Type': 'text/html; charset=utf-8',
        'Set-Cookie': 'origin_probe=' + subject + '; Path=/; HttpOnly; SameSite=Strict',
      }).end(root)
      return
    }
    if (req.method === 'GET' && req.url === '/fixture.js') {
      res.writeHead(200, { 'Content-Type': 'text/javascript; charset=utf-8' }).end(script)
      return
    }
    if (req.method !== 'POST' || req.url !== relay) { res.writeHead(404).end(); return }
    if (posts.length >= 5) { overflow = true; res.writeHead(429).end(); return }
    let bytes = 0
    const chunks = []
    try {
      for await (const chunk of req) {
        bytes += chunk.length
        if (bytes > bodyLimit) { overflow = true; res.writeHead(413).end(); return }
        chunks.push(chunk)
      }
    } catch { return }
    const body = Buffer.concat(chunks)
    const expected = subject === 'a' ? A : B
    const other = subject === 'a' ? B : A
    posts.push({
      subject,
      cookieMatches: req.headers.cookie === 'origin_probe=' + subject,
      bindingMatches: req.headers['x-telemetry-session'] === expected,
      bodyMatches: body.includes(expected) && !body.includes(other),
      protobuf: req.headers['content-type'] === 'application/x-protobuf',
    })
    if (subject === 'a' && posts.filter(entry => entry.subject === 'a').length === 2) {
      pending = { started: performance.now(), closedMs: null }
      res.once('close', () => { pending.closedMs = Math.round(performance.now() - pending.started) })
      return
    }
    res.writeHead(202, { 'X-Telemetry-Accepted': '1' }).end()
  })
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  const { port } = server.address()
  return {
    a: 'http://localhost:' + port,
    b: 'http://127.0.0.1:' + port,
    posts,
    pending: () => pending,
    overflow: () => overflow,
    close() {
      server.closeAllConnections()
      return new Promise((resolve, reject) => server.close(error => error ? reject(error) : resolve()))
    },
  }
}
