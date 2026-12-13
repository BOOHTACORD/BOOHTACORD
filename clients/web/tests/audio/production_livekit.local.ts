import { expect, test } from '@playwright/test'

for (const mode of ['rnnoise', 'deepfilter', 'auto']) {
  test(`ordinary ${mode} sends processed audio through an isolated SFU and resumes after mute`, async ({ browser }) => {
    const senderContext = await browser.newContext({ permissions: ['microphone'] })
    const receiverContext = await browser.newContext()
    const sender = await senderContext.newPage(), receiver = await receiverContext.newPage()
    try {
      await sender.addInitScript(() => {
        const Native = window.AudioContext
        window.AudioContext = class extends Native {
          constructor(options?: AudioContextOptions) { super({ ...options, sampleRate: 48000 }) }
        }
      })
      for (const page of [sender, receiver]) {
        await page.goto('/tests/audio/fixture.html')
        await page.waitForFunction(() => 'microphoneJoinGate' in window && 'livekitAudioGate' in window)
      }
      await receiver.evaluate(() => (window as any).livekitAudioGate.receiver())
      const joined = await sender.evaluate(mode => (window as any).microphoneJoinGate.join(mode, false), mode)
      expect(joined).toMatchObject({ microphone: 'PUBLISHED', publications: 1, enabledAtPublish: [false],
        processingState: { requestedMode: mode, status: 'active' } })
      if (mode !== 'auto') expect(joined.processingState.effectiveMode).toBe(mode)
      else expect(['deepfilter', 'rnnoise', 'browser']).toContain(joined.processingState.effectiveMode)
      if (mode === 'rnnoise') expect(joined.processingState.modelId).toBe('rnnoise-release-v0.2')
      await expect.poll(async () => {
        const sample = await receiver.evaluate(() => (window as any).livekitAudioGate.read())
        return sample.readings.some((value: any) => value.rms > .001 && value.nonfinite === 0)
      }, { timeout: 15000 }).toBe(true)
      await sender.evaluate(() => (window as any).microphoneJoinGate.mute())
      await receiver.waitForTimeout(400)
      await receiver.evaluate(() => (window as any).livekitAudioGate.read())
      await receiver.waitForTimeout(400)
      const muted = await receiver.evaluate(() => (window as any).livekitAudioGate.read())
      expect(muted.readings.length).toBeGreaterThan(0)
      expect(muted.readings.every((value: any) => value.peak < .0001 && value.nonfinite === 0)).toBe(true)
      const unmuted = await sender.evaluate(mode => (window as any).microphoneJoinGate.unmute(mode), mode)
      expect(unmuted.publications).toBe(1)
      expect(unmuted.processing).toMatchObject({ requestedMode: mode, status: 'active' })
      if (mode !== 'auto') expect(unmuted.processing.effectiveMode).toBe(mode)
      else expect(['deepfilter', 'rnnoise', 'browser']).toContain(unmuted.processing.effectiveMode)
      await expect.poll(async () => {
        const sample = await receiver.evaluate(() => (window as any).livekitAudioGate.read())
        return sample.readings.some((value: any) => Number.isFinite(value.rms) && value.rms > .001 && value.nonfinite === 0)
      }, { timeout: 15000 }).toBe(true)
    } finally {
      await sender.evaluate(() => (window as any).microphoneJoinGate?.stop()).catch(() => {})
      await receiver.evaluate(() => (window as any).livekitAudioGate?.stop()).catch(() => {})
      await senderContext.close(); await receiverContext.close()
    }
  })
}
