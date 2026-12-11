const http = require('node:http')

const SIGNALING = new Set(['/rtc', '/rtc/validate', '/rtc/v1', '/rtc/v1/validate'])

// Each Chromium process keeps a trusted loopback origin. The WebSocket
// carries only signaling; the browser selects the SFU's bridge UDP candidate.
async function serveSignaling(sfu, web) {
  const isSignal = request => SIGNALING.has(new URL(request.url, 'http://localhost').pathname)
  const forward = (request, hostname, port) => http.request({
    hostname, port, path: request.url, method: request.method, headers: request.headers,
  })
  const server = http.createServer((request, response) => {
    const signaling = isSignal(request)
    if (!signaling && !['GET', 'HEAD'].includes(request.method)) {
      response.writeHead(405)
      response.end()
      return
    }
    const upstream = signaling ? forward(request, sfu, 7880) : forward(request, web, 4801)
    upstream.on('response', reply => {
      response.writeHead(reply.statusCode, reply.headers)
      reply.pipe(response)
    })
    upstream.on('error', () => { response.writeHead(502); response.end() })
    request.pipe(upstream)
  })
  server.on('upgrade', (request, browserSocket, firstBrowserBytes) => {
    browserSocket.on('error', () => browserSocket.destroy())
    if (!isSignal(request)) return browserSocket.destroy()
    const upstream = forward(request, sfu, 7880)
    upstream.on('error', () => browserSocket.destroy())
    upstream.on('response', response => {
      response.resume()
      browserSocket.end('HTTP/1.1 ' + response.statusCode + ' ' + response.statusMessage + '\r\nConnection: close\r\n\r\n')
    })
    upstream.on('upgrade', (response, sfuSocket, firstSfuBytes) => {
      sfuSocket.on('error', () => browserSocket.destroy())
      sfuSocket.on('close', () => browserSocket.destroy())
      browserSocket.on('close', () => sfuSocket.destroy())
      const headers = []
      for (let i = 0; i < response.rawHeaders.length; i += 2) {
        headers.push(response.rawHeaders[i] + ': ' + response.rawHeaders[i + 1])
      }
      browserSocket.write('HTTP/1.1 101 Switching Protocols\r\n' + headers.join('\r\n') + '\r\n\r\n')
      if (firstBrowserBytes.length) sfuSocket.write(firstBrowserBytes)
      if (firstSfuBytes.length) browserSocket.write(firstSfuBytes)
      browserSocket.pipe(sfuSocket).pipe(browserSocket)
    })
    upstream.end()
  })
  await new Promise((resolve, reject) => {
    server.once('error', reject)
    server.listen(0, '127.0.0.1', resolve)
  })
  return { origin: 'http://127.0.0.1:' + server.address().port, close: () => server.close() }
}

module.exports = { serveSignaling }
