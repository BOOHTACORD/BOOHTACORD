import { expect } from '../../client_lifecycle/request.mjs'
import { selectVisibleStream } from '../../critical_client_acceptance/select_stream.mjs'
import { holdFirstViewerFrame } from './first_frame_gate.mjs'

// Only the OS-picker boundary is synthetic; the canvas stream travels through the
// real admission, SFU, decoding and stop path of the production application.
export async function screenJourney(sender, receiver, stage, reconnect, seenTimeout) {
  let frameGate
  const profileStatuses = []
  const telemetryStatuses = []
  const onResponse = response => {
    try {
      const url = new URL(response.url())
      if (url.origin !== 'https://localhost:4810') return
      if (/\/api\/v1\/voice\/leases\/[^/]+\/screen-profile\/v1$/.test(url.pathname)) profileStatuses.push(response.status())
      if (/\/api\/v1\/voice\/leases\/[^/]+\/screen-telemetry$/.test(url.pathname)) telemetryStatuses.push(response.status())
    } catch { /* Keep acceptance diagnostics bounded and content-free. */ }
  }
  sender.on('response', onResponse)
  await sender.evaluate(() => {
    const state = window.__qaScreenJourney = { original: navigator.mediaDevices.getDisplayMedia.bind(navigator.mediaDevices), track: null, timer: null }
    navigator.mediaDevices.getDisplayMedia = async () => {
      const canvas = document.createElement('canvas'); canvas.width = 640; canvas.height = 360
      const context = canvas.getContext('2d'); let n = 0
      const draw = () => { context.fillStyle = Math.floor(n / 20) % 2 ? '#ba4848' : '#4848ba'; context.fillRect(0, 0, 640, 360); context.fillStyle = '#ffffff'; context.fillRect(n % 580, 150, 60, 60) }
      draw(); state.timer = setInterval(() => { n++; draw() }, 33)
      const stream = canvas.captureStream(30)
      state.track = stream.getVideoTracks()[0]
      return stream
    }
  })
  const dock = sender.getByTestId('voice-dock')
  try {
    await dock.getByRole('button', { name: 'Начать демонстрацию экрана', exact: true }).click()
    const setup = sender.getByRole('dialog', { name: 'Демонстрация экрана', exact: true })
    await setup.getByRole('radio', { name: '720p' }).check()
    await setup.getByRole('radio', { name: '30 FPS', exact: true }).check()
    await setup.getByRole('button', { name: 'Начать трансляцию', exact: true }).click()
    await expect(dock.getByRole('button', { name: 'Остановить демонстрацию экрана', exact: true })).toBeEnabled({ timeout: 30000 })
    stage('sharing-started')
    await expect.poll(() => sender.locator('video.screen-player').evaluate(video => video.videoWidth > 0 && video.getVideoPlaybackQuality().totalVideoFrames > 0), { timeout: 30000 }).toBe(true)
    stage('sender-preview-decoded')
    await receiver.bringToFront()
    const preview = receiver.getByTestId('participant-screen-preview')
    await expect(preview).toBeVisible({ timeout: 30000 })
    stage('preview-card')
    await expect.poll(() => preview.locator('img').evaluate(img => img.naturalWidth), { timeout: 30000 }).toBeGreaterThan(0)
    stage('preview-image')
    if (seenTimeout) frameGate = await holdFirstViewerFrame(receiver)
    await selectVisibleStream(receiver)
    stage(frameGate ? 'wait-first-frame-timeout' : 'receiver-selected')
    const firstFrameRetry = await frameGate?.release(seenTimeout)
    stage('receiver-frames')
    const samples = []
    const colors = new Set()
    await expect.poll(async () => {
      const sample = await receiver.evaluate(() => {
        const video = document.querySelector('video.screen-player')
        if (!video || video.videoWidth === 0) return null
        const canvas = document.createElement('canvas'); canvas.width = 32; canvas.height = 18
        const context = canvas.getContext('2d', { willReadFrequently: true })
        context.drawImage(video, 0, 0, canvas.width, canvas.height)
        const { data } = context.getImageData(0, 0, canvas.width, canvas.height)
        let red = 0; let blue = 0
        for (let index = 0; index < data.length; index += 4) {
          if (data[index] > data[index + 2]) red += data[index] - data[index + 2]
          else blue += data[index + 2] - data[index]
        }
        if (Math.abs(red - blue) < 32 * 18 * 50) return null
        return { frames: video.getVideoPlaybackQuality().totalVideoFrames, dominant: red > blue ? 'red' : 'blue' }
      })
      if (sample) { samples.push(sample); colors.add(sample.dominant) }
      return samples.length && samples.at(-1).frames - samples[0].frames >= 2 ? colors.size : 0
    }, { timeout: 20000, intervals: [150, 200, 300] }).toBe(2)
    const frames = samples.at(-1).frames - samples[0].frames
    expect(frames).toBeGreaterThan(1)
    stage('receiver-frames-advance')
    stage('receiver-colors-alternate')
    const recovered = await reconnect?.(stage)
    await expect.poll(() => profileStatuses.includes(204), { timeout: 15000 }).toBe(true)
    stage('screen-profile-accepted')
    await expect.poll(() => telemetryStatuses.length, { timeout: 15000 }).toBeGreaterThan(0)
    expect(telemetryStatuses.every(status => status === 204)).toBe(true)
    stage('screen-telemetry-accepted')
    await dock.getByRole('button', { name: 'Остановить демонстрацию экрана', exact: true }).click()
    await expect.poll(() => sender.evaluate(() => window.__qaScreenJourney?.track?.readyState ?? 'missing'), { timeout: 15000 }).toBe('ended')
    stage('sender-track-ended')
    const player = receiver.locator('video.screen-player')
    await expect(player).toBeHidden({ timeout: 15000 })
    await expect.poll(() => player.evaluateAll(nodes => nodes.every(video =>
      !video.srcObject?.getVideoTracks().some(track => track.readyState === 'live')
    )), { timeout: 15000 }).toBe(true)
    await expect(receiver.getByTestId('participant-screen-preview')).toHaveCount(0, { timeout: 15000 })
    await expect(receiver.getByTestId('stream-select')).toHaveCount(0, { timeout: 15000 })
    stage('receiver-player-detached')
    for (const page of [sender, receiver]) await expect(page.getByTestId('voice-dock').locator('.voice-status')).toHaveText('Голос подключён')
    stage('voice-docks-connected')
    return { frames, colors: colors.size, recovered, firstFrameRetry }
  } finally {
    await frameGate?.restore()
    sender.off('response', onResponse)
    await sender.evaluate(() => {
      const state = window.__qaScreenJourney
      navigator.mediaDevices.getDisplayMedia = state.original
      clearInterval(state.timer); state.track?.stop()
      delete window.__qaScreenJourney
    })
  }
}
