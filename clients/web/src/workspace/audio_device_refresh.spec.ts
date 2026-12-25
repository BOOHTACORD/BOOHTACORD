import { describe, expect, it, vi } from 'vitest'

import { createAudioDeviceRefresh } from './audio_device_refresh'

function createStages() {
  const order: string[] = []
  const made = {
    loadInput: vi.fn(async () => { order.push('input') }),
    load: vi.fn(async () => { order.push('scan') }),
    reconcileInput: vi.fn(async () => { order.push('reconcile') }),
  }
  return { made, order }
}

describe('audio device refresh admission', () => {
  it('sets pending synchronously at admission and refuses same-task duplicate explicit intents', async () => {
    const { made, order } = createStages()
    const refresh = createAudioDeviceRefresh(made)
    expect(refresh.pending.value).toBe(false)
    const running = refresh.request()
    expect(refresh.pending.value).toBe(true)
    await refresh.request()
    await refresh.request()
    await running
    expect(made.loadInput).toHaveBeenCalledTimes(1)
    expect(made.load).toHaveBeenCalledTimes(1)
    expect(made.reconcileInput).toHaveBeenCalledTimes(1)
    expect(order).toEqual(['input', 'scan', 'reconcile'])
    expect(refresh.pending.value).toBe(false)
  })

  it('keeps pending across the whole pipeline and calls done once at the end', async () => {
    let release: (() => void) | undefined
    const made = {
      loadInput: vi.fn(async () => { await new Promise<void>(resolve => { release = resolve }) }),
      load: vi.fn(async () => {}), reconcileInput: vi.fn(async () => {}),
    }
    const refresh = createAudioDeviceRefresh(made)
    const done = vi.fn()
    const running = refresh.request(done)
    expect(refresh.pending.value).toBe(true)
    expect(done).not.toHaveBeenCalled()
    release!()
    await running
    expect(done).toHaveBeenCalledTimes(1)
    expect(refresh.pending.value).toBe(false)
  })

  it('coalesces devicechange during pending work into one latest follow-up', async () => {
    const { made } = createStages()
    const refresh = createAudioDeviceRefresh(made)
    const running = refresh.request()
    await refresh.deviceChanged()
    await refresh.deviceChanged()
    expect(made.load).toHaveBeenCalledTimes(1)
    await running
    expect(made.load).toHaveBeenCalledTimes(2)
    expect(made.reconcileInput).toHaveBeenCalledTimes(2)
    expect(refresh.pending.value).toBe(false)
  })

  it('runs its own pipeline for a devicechange while idle', async () => {
    const { made, order } = createStages()
    const refresh = createAudioDeviceRefresh(made)
    await refresh.deviceChanged()
    expect(made.load).toHaveBeenCalledTimes(1)
    expect(order).toEqual(['input', 'scan', 'reconcile'])
    expect(refresh.pending.value).toBe(false)
  })

  it('clears pending and calls done even when a stage rejects', async () => {
    const made = {
      loadInput: vi.fn(async () => {}),
      load: vi.fn(async () => { throw new Error('scan rejected') }),
      reconcileInput: vi.fn(async () => {}),
    }
    const refresh = createAudioDeviceRefresh(made)
    const done = vi.fn()
    await expect(refresh.request(done)).rejects.toThrow('scan rejected')
    expect(done).toHaveBeenCalledTimes(1)
    expect(refresh.pending.value).toBe(false)
    expect(made.reconcileInput).not.toHaveBeenCalled()
  })
})