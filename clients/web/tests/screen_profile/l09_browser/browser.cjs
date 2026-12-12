const { chromium } = require('playwright')
const { setTimeout: sleep } = require('node:timers/promises')
const { serveSignaling } = require('./signaling.cjs')

async function waitReady(label, url) {
  for (let attempt = 0; attempt < 30; attempt++) {
    try {
      if ((await fetch(url, { signal: AbortSignal.timeout(1200) })).ok) return
    } catch { /* Wait for only the owned QA service. */ }
    await sleep(500)
  }
  throw new Error(label + ' readiness failed inside the private bridge')
}

async function main() {
  const [sfu, web] = process.argv.slice(2)
  await waitReady('SFU', 'http://' + sfu + ':7880/')
  await waitReady('Vite', 'http://' + web + ':4801/tests/screen_profile/screen_matrix_l01.html')
  const proxy = await serveSignaling(sfu, web)
  let server
  try {
    server = await chromium.launchServer({
      host: '0.0.0.0', args: ['--no-proxy-server', '--autoplay-policy=no-user-gesture-required'],
    })
    console.log(JSON.stringify({ playwright: server.wsEndpoint(), origin: proxy.origin }))
    await new Promise(resolve => {
      server.once('close', resolve)
      process.once('SIGTERM', resolve)
      process.once('SIGINT', resolve)
    })
  } finally {
    try { await server?.close() } finally { proxy.close() }
  }
}

main().catch(error => {
  console.error(error.message.replace(/wss?:\/\/[^\s]+/g, '[private signaling endpoint]'))
  process.exitCode = 1
})
