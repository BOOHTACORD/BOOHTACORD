import { afterEach, describe, expect, it, vi } from 'vitest'
import type { ScreenPreviewFrame, ScreenPreviewHint } from './client'
import { LatestScreenPreviewReader } from './reader'

const hint: ScreenPreviewHint = { leaseId: 'publisher', generationId: 'first', revision: 1 }
const frame = (revision: number) => ({ revision, bytes: Uint8Array.of(revision) })
const settle = async () => { await Promise.resolve(); await Promise.resolve() }

describe('one preview poll per visible source', () => {
  afterEach(() => { vi.useRealTimers() })

  it.each([1, 5, 20])('bounds reads and cleanup after %i completed revisions', async count => {
    vi.useFakeTimers()
    const blocked: (() => void)[] = []
    let peak = 0
    const read = vi.fn(async (current: ScreenPreviewHint) => {
      await new Promise<void>(resolve => blocked.push(resolve))
      return frame(current.revision)
    })
    async function release() {
      peak = Math.max(peak, blocked.length)
      blocked.splice(0).forEach(resolve => resolve())
      await settle()
    }
    const apply = vi.fn()
    const reader = new LatestScreenPreviewReader({ apply, clear: vi.fn() }, vi.fn(), read)
    for (let revision = 1; revision <= count; revision++) {
      reader.accept({ ...hint, revision })
      await release()
      expect(apply).toHaveBeenCalledTimes(revision)
    }
    const timers = vi.getTimerCount()
    for (let interval = 0; interval < 2; interval++) {
      vi.advanceTimersByTime(30_000)
      await release()
    }
    reader.clear()
    expect({ timers, reads: read.mock.calls.length, peak, after: vi.getTimerCount() })
      .toEqual({ timers: 1, reads: count + 2, peak: 1, after: 0 })
  })

  it('coalesces overlapping hints without moving the poll for duplicates', async () => {
    vi.useFakeTimers()
    let finish!: (value: ScreenPreviewFrame) => void
    const read = vi.fn().mockResolvedValueOnce(frame(1))
      .mockImplementationOnce(() => new Promise(resolve => { finish = resolve }))
      .mockResolvedValue(frame(4))
    const apply = vi.fn()
    const reader = new LatestScreenPreviewReader({ apply, clear: vi.fn() }, vi.fn(), read)
    reader.accept(hint)
    await settle()
    vi.advanceTimersByTime(29_999)
    reader.accept(hint)
    vi.advanceTimersByTime(1)
    expect(read).toHaveBeenCalledTimes(2)
    for (const revision of [2, 4, 3, 4]) reader.accept({ ...hint, revision })
    vi.advanceTimersByTime(30_000)
    expect(read).toHaveBeenCalledTimes(2)
    finish(frame(2))
    await settle()
    expect(read).toHaveBeenCalledTimes(3)
    expect(read.mock.calls[2][0].revision).toBe(4)
    expect(apply).toHaveBeenCalledTimes(2)
    expect(apply).toHaveBeenLastCalledWith({ ...hint, revision: 4 }, frame(4).bytes)
    reader.clear()
  })

  it('keeps the highest queued revision across out-of-order notifications', async () => {
    vi.useFakeTimers()
    let finish!: (value: ScreenPreviewFrame) => void
    const read = vi.fn().mockImplementationOnce(() => new Promise(resolve => { finish = resolve }))
      .mockResolvedValue(frame(5))
    const reader = new LatestScreenPreviewReader({ apply: vi.fn(), clear: vi.fn() }, vi.fn(), read)
    for (const revision of [1, 5, 3]) reader.accept({ ...hint, revision })
    finish(frame(1))
    await settle()
    expect(read.mock.calls[1][0].revision).toBe(5)
    reader.clear()
  })

  it('isolates other leases and ignores obsolete responses after replacement and revocation', async () => {
    vi.useFakeTimers()
    let finish!: (value: ScreenPreviewFrame) => void
    const read = vi.fn().mockImplementationOnce(() => new Promise(resolve => { finish = resolve }))
      .mockResolvedValue(frame(1))
    const apply = vi.fn()
    const reader = new LatestScreenPreviewReader({ apply, clear: vi.fn() }, vi.fn(), read)
    reader.accept(hint)
    reader.accept({ ...hint, leaseId: 'other' })
    reader.accept({ ...hint, generationId: 'next' })
    await settle()
    finish(frame(9))
    await settle()
    expect(apply).toHaveBeenCalledTimes(2)
    expect(vi.getTimerCount()).toBe(2)
    reader.invalidate(hint.leaseId, 'next')
    await vi.advanceTimersByTimeAsync(30_000)
    expect(read.mock.calls.map(([item]) => item.leaseId)).toEqual(['publisher', 'other', 'publisher', 'other'])
    reader.clear()
    expect(vi.getTimerCount()).toBe(0)
  })
})
