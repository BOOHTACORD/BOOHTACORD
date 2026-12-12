// Replace only the OS picker with generated video and a tone in this owned page.
export async function installCapture(sender) {
  await sender.evaluate(() => {
    const state = window.__qaScreenAudio = {
      original: navigator.mediaDevices.getDisplayMedia,
      context: null,
      timer: null,
      stream: null,
      requestedAudio: false,
    }
    navigator.mediaDevices.getDisplayMedia = async constraints => {
      if (state.stream) throw new Error('unexpected-second-screen-capture')
      state.requestedAudio = Boolean(constraints?.audio)
      const canvas = document.createElement('canvas')
      canvas.width = 640
      canvas.height = 360
      const painter = canvas.getContext('2d')
      let frame = 0
      const draw = () => {
        painter.fillStyle = frame++ % 60 < 30 ? '#884444' : '#444488'
        painter.fillRect(0, 0, canvas.width, canvas.height)
      }
      draw()
      state.timer = setInterval(draw, 33)
      const video = canvas.captureStream(30).getVideoTracks()[0]
      state.context = new AudioContext()
      const destination = state.context.createMediaStreamDestination()
      const tone = state.context.createOscillator()
      tone.frequency.value = 440
      tone.connect(destination)
      tone.start()
      state.stream = new MediaStream([video, ...destination.stream.getAudioTracks()])
      await state.context.resume()
      return state.stream
    }
  })
}

export async function restoreCapture(sender) {
  await sender.evaluate(async () => {
    const state = window.__qaScreenAudio
    if (!state) return
    navigator.mediaDevices.getDisplayMedia = state.original
    clearInterval(state.timer)
    state.stream?.getTracks().forEach(track => track.stop())
    if (state.context && state.context.state !== 'closed') await state.context.close()
    delete window.__qaScreenAudio
  })
}
