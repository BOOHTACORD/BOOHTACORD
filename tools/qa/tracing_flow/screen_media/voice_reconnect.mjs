import { expect } from '../../client_lifecycle/request.mjs'

export async function watchVoice(page) {
  await page.addInitScript(() => {
    const native = window.WebSocket
    const sockets = []
    window.__qaLiveSockets = sockets
    window.WebSocket = new Proxy(native, {
      construct(target, args) {
        const socket = new target(...args)
        try {
          if (/\/rtc(?:\/v1)?$/.test(new URL(args[0]).pathname)) sockets.push(socket)
        } catch { /* Sockets with unparsable URLs stay untracked. */ }
        return socket
      },
    })
  })
  return async function reconnect(stage) {
    stage('voice-baseline')
    const timeOrigin = await page.evaluate(() => {
      const sockets = window.__qaLiveSockets
      const peers = window.__qaPeers
      const open = sockets.filter(socket => socket.readyState === WebSocket.OPEN)
      const connected = peers.filter(peer => peer.connectionState === 'connected')
      const video = document.querySelector('video.screen-player')
      if (open.length !== 1 || !connected.length || !video?.videoWidth ||
          video.paused || !video.getVideoPlaybackQuality().totalVideoFrames) {
        throw new Error('voice-not-ready')
      }
      // Snapshot every existing transport, including pending handshakes.
      window.__qaCut = {
        socket: open[0], connected, sockets: new Set(sockets), peers: new Set(peers),
      }
      open[0].close(4000)
      for (const peer of connected) peer.close()
      return performance.timeOrigin
    })
    stage('voice-socket')
    await expect.poll(() => page.evaluate(() => {
      const cut = window.__qaCut
      return cut?.socket.readyState === WebSocket.CLOSED && window.__qaLiveSockets.some(
        socket => !cut.sockets.has(socket) && socket.readyState === WebSocket.OPEN,
      )
    }), { timeout: 22000 }).toBe(true)
    stage('voice-peer')
    await expect.poll(() => page.evaluate(() => {
      const cut = window.__qaCut
      return cut?.connected.every(peer => peer.connectionState === 'closed') &&
        window.__qaPeers.some(peer => !cut.peers.has(peer) && peer.connectionState === 'connected')
    }), { timeout: 22000 }).toBe(true)
    stage('voice-dock')
    await expect(page.getByTestId('voice-dock').locator('.voice-status')).toHaveText('Голос подключён', { timeout: 22000 })
    stage('voice-frames')
    let frames = 0
    await expect.poll(async () => {
      frames = await page.evaluate(() => {
        const video = document.querySelector('video.screen-player')
        const track = video?.srcObject?.getVideoTracks().find(item => item.readyState === 'live')
        if (!track || track.muted || video.paused || !video.videoWidth) return 0
        const source = window.__qaPeers.some(peer =>
          !window.__qaCut.peers.has(peer) && peer.connectionState === 'connected' &&
          peer.getReceivers().some(receiver => receiver.track === track))
        if (!source) return 0
        const current = video.getVideoPlaybackQuality().totalVideoFrames
        const sample = window.__qaFrameBaseline
        if (sample?.track !== track || sample.video !== video) {
          window.__qaFrameBaseline = { track, video, current }
          return 0
        }
        return current - sample.current
      })
      return frames
    }, { timeout: 30000 }).toBeGreaterThan(1)
    expect(await page.evaluate(() => performance.timeOrigin)).toBe(timeOrigin)
    return { frames }
  }
}
