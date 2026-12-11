import { expect } from '../../../qa/client_lifecycle/request.mjs'
import { openViewerPanel } from '../../../qa/critical_client_acceptance/select_stream.mjs'

const SYNTHETIC_PICKER = color => {
  navigator.mediaDevices.getDisplayMedia = async () => {
    const canvas = document.createElement('canvas')
    canvas.width = 640
    canvas.height = 360
    const context = canvas.getContext('2d')
    let n = 0
    const draw = () => {
      context.fillStyle = color
      context.fillRect(0, 0, canvas.width, canvas.height)
      context.fillStyle = 'white'
      context.fillRect((n++ * 7) % 600, 110, 40, 100)
    }
    draw()
    const stream = canvas.captureStream(12)
    const [track] = stream.getVideoTracks()
    const timer = setInterval(draw, 80)
    const stop = track.stop.bind(track)
    track.stop = () => { clearInterval(timer); stop() }
    track.addEventListener('ended', () => clearInterval(timer), { once: true })
    return stream
  }
}

export async function publishScreen(page, color) {
  await page.evaluate(SYNTHETIC_PICKER, color)
  const dock = page.getByTestId('voice-dock')
  await dock.getByRole('button', { name: 'Начать демонстрацию экрана', exact: true }).click()
  const setup = page.getByRole('dialog', { name: 'Демонстрация экрана', exact: true })
  await setup.getByRole('radio', { name: '720p' }).check()
  await setup.getByRole('radio', { name: '30 FPS', exact: true }).check()
  await setup.getByRole('button', { name: 'Начать трансляцию', exact: true }).click()
  await expect(dock.getByRole('button', { name: 'Остановить демонстрацию экрана', exact: true })).toBeEnabled({ timeout: 30000 })
  console.log('stage=owned-browser-screen-published')
}

export async function sampleScreen(page) {
  return page.evaluate(async () => {
    const video = [...document.querySelectorAll('video.screen-player')].find(player => player.getClientRects().length > 0)
    const parsed = { rendered: video?.getVideoPlaybackQuality().totalVideoFrames ?? 0, decoded: 0, encoded: 0 }
    for (const peer of window.__qaPeers.filter(peer => peer.connectionState === 'connected')) {
      for (const item of (await peer.getStats()).values()) {
        if (item.kind !== 'video') continue
        if (item.type === 'inbound-rtp') parsed.decoded += item.framesDecoded ?? 0
        if (item.type === 'outbound-rtp') parsed.encoded += item.framesEncoded ?? 0
      }
    }
    return parsed
  })
}

export async function selectScreen(page, publisherLogin) {
  console.log('stage=owned-browser-screen-selection-start')
  const preview = page.getByRole('button', { name: `Открыть трансляцию ${publisherLogin}`, exact: true })
  if (await preview.isVisible()) await preview.click()
  else {
    await openViewerPanel(page, 'streams')
    await page.getByRole('button', { name: new RegExp(`^Экран ${publisherLogin} · Эфир`) }).click()
  }
  console.log('stage=owned-browser-screen-selection-clicked')
  await expect(page.locator('.screen-stage-label:visible')).toContainText(`Экран ${publisherLogin}`)
  console.log('stage=owned-browser-screen-selection-labeled')
  await expect(page.locator('video.screen-player:visible')).toHaveCount(1, { timeout: 25000 })
  console.log('stage=owned-browser-screen-player-visible')
  try {
    await expect.poll(async () => {
      const { decoded, rendered } = await sampleScreen(page)
      return decoded > 0 && rendered > 0
    }, { timeout: 25000 }).toBe(true)
  } catch (error) {
    const counters = await sampleScreen(page)
    const player = await page.locator('video.screen-player:visible').evaluate(video => ({
      readyState: video.readyState, paused: video.paused, error: video.error?.code ?? null,
      trackStates: video.srcObject instanceof MediaStream
        ? video.srcObject.getVideoTracks().map(track => ({ readyState: track.readyState, muted: track.muted }))
        : [],
    })).catch(() => null)
    console.error(JSON.stringify({ stage: 'owned-browser-screen-no-frames', counters, player }))
    throw error
  }
  console.log('stage=owned-browser-screen-selected')
}