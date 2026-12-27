import { loginWithBudget } from './login_budget.mjs'
import { setTimeout as delay } from 'node:timers/promises'
import { channel, expect, login } from '../../qa/client_lifecycle/request.mjs'
import { connected } from '../../qa/critical_client_acceptance/media_connected.mjs'
import { watchActor } from './actor_diagnostics.mjs'
import { watchDelivery } from './delivery.mjs'
import { sampleVoice } from './audio.mjs'

const observePeers = () => {
  window.__qaPeers = []
  window.RTCPeerConnection = new Proxy(window.RTCPeerConnection, {
    construct(target, args) {
      const peer = Reflect.construct(target, args)
      window.__qaPeers.push(peer)
      return peer
    },
  })
}

export async function openActor(browser, actor, roomName, roomId, sender, ordinal, installWatch, onThrottle) {
  let phase = 'context'
  let diagnostic
  const started = performance.now()
  try {
    const context = await browser.newContext({
      ignoreHTTPSErrors: true, viewport: { width: 1440, height: 900 },
      permissions: sender ? ['microphone'] : [],
    })
    const page = await context.newPage()
    if (!sender) watchDelivery(page)
    diagnostic = watchActor(page)
    await page.addInitScript(observePeers)
    if (installWatch) await installWatch(page)
    phase = 'login'
    await loginWithBudget(() => login(page, actor.Login, actor.Password), diagnostic.retryAfter, async ms => {
      onThrottle(ms)
      process.stderr.write('voice-login-backoff-ms=' + ms + '\n')
      await delay(ms)
    })
    phase = 'room-navigation'
    await channel(page, roomName, roomId)
    phase = 'voice-admission'
    const joinStart = performance.now()
    await page.getByRole('button', { name: sender ? 'Войти' : 'Без микрофона', exact: true }).click()
    phase = 'voice-ready'
    await connected(page)
    const joinMs = Math.round(performance.now() - joinStart)
    if (sender) {
      phase = 'unmute'
      const dock = page.getByTestId('voice-dock')
      const enable = dock.getByRole('button', { name: 'Включить микрофон', exact: true })
      if (await enable.isVisible()) await enable.click()
      await expect(dock.getByRole('button', { name: 'Выключить микрофон', exact: true })).toBeVisible()
      phase = 'media-outbound'
      await expect.poll(async () => (await sampleVoice(page)).packetsSent).toBeGreaterThan(0)
    }
    return { page, joinMs }
  } catch (error) {
    const measured = diagnostic && await Promise.race([
      diagnostic.read(error).catch(() => undefined), delay(3000, undefined, { ref: false }),
    ])
    const details = { ordinal, phase, elapsedMs: Math.round(performance.now() - started), measured }
    process.stderr.write('voice-actor-failure=' + JSON.stringify(details) + '\n')
    throw error
  } finally {
    diagnostic?.close()
  }
}
