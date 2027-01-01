// Switching back to maintain-framerate mid-stream can drop VP8 to 720p
// even after stable 1080p60. Preserve the SDK's congestion control and RTP
// budget. Release this preference with the scaled track, including on failure.
export async function preferScaledResolution(sender: RTCRtpSender, raw: MediaStreamTrack, output: MediaStreamTrack) {
  const noop = async () => {}
  try {
    const params = sender.getParameters()
    if (sender.track !== raw || params.degradationPreference !== 'maintain-framerate') return noop
    await sender.setParameters({ ...params, degradationPreference: 'maintain-resolution' })
  } catch { return noop }

  let restoring: Promise<void> | undefined
  const restore = () => restoring ??= (async () => {
    // Another SDK transaction may have invalidated the parameters.
    for (let attempt = 0; attempt < 2; attempt++) {
      if (sender.track !== output && sender.track !== raw) return
      const params = sender.getParameters()
      if (params.degradationPreference !== 'maintain-resolution') return
      try {
        await sender.setParameters({ ...params, degradationPreference: 'maintain-framerate' })
        return
      } catch (error) {
        if (!(error instanceof DOMException) || error.name !== 'InvalidModificationError') return
      }
    }
  })().catch(() => {})
  return restore
}
