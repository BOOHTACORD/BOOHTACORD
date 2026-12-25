import { afterEach, describe, expect, it, vi } from 'vitest'

import { createSpeakerCheck, SPEAKER_FAILED, SPEAKER_PENDING, SPEAKER_PLAYED } from './action'

// The speaker-check admission contract without a browser: the body and the active element are
// stubbed so the focus handoff, the synchronous admission and the generation invalidation are
// observable directly. The real playback stays injected, so nothing here touches audio hardware.

const body = { id: 'qa-body' }
const active = { current: undefined as unknown }
vi.stubGlobal('document', { body, get activeElement() { return active.current } })

const trigger = (connected = true): HTMLElement => ({ focus: vi.fn(), isConnected: connected }) as unknown as HTMLElement
const focused = (): HTMLElement => { active.current = body; return trigger() }
const check = (play: (outputId: string) => Promise<void>) => createSpeakerCheck({ outputId: () => 'qa-speaker-a', play })

afterEach(() => { active.current = undefined })

describe('speaker check admission', () => {
  it('raises busy synchronously at admission and refuses same-task duplicate intents', async () => {
    let release: (() => void) | undefined
    const play = vi.fn(() => new Promise<void>(resolve => { release = resolve }))
    const running = createSpeakerCheck({ outputId: () => 'qa-speaker-a', play })
    expect(running.busy.value).toBe(false)
    const admitted = running.run(focused(), true)
    expect(running.busy.value).toBe(true)
    expect(running.status.value).toBe(SPEAKER_PENDING)
    await running.run(focused(), true)
    await running.run(trigger(), false)
    expect(play).toHaveBeenCalledTimes(1)
    release?.()
    await admitted
    expect(running.busy.value).toBe(false)
  })

  it('reports the played status, the real rejection message and the fallback, clearing busy each time', async () => {
    const played = check(async () => {})
    await played.run(focused(), false)
    expect(played.status.value).toBe(SPEAKER_PLAYED)
    const rejected = check(async () => { throw new Error('Воспроизведение заблокировано.') })
    await rejected.run(focused(), false)
    expect(rejected.status.value).toBe('Воспроизведение заблокировано.')
    const plain = check(async () => { throw 'qa' })
    await plain.run(focused(), false)
    expect(plain.status.value).toBe(SPEAKER_FAILED)
    expect([played.busy.value, rejected.busy.value, plain.busy.value]).toEqual([false, false, false])
  })

  it('plays the output snapshot admitted before the first await', async () => {
    let outputId = 'qa-speaker-a'
    let release: (() => void) | undefined
    const play = vi.fn(() => new Promise<void>(resolve => { release = resolve }))
    const running = createSpeakerCheck({ outputId: () => outputId, play })
    const admitted = running.run(trigger(), false)
    outputId = 'qa-speaker-b'
    release?.()
    await admitted
    expect(play).toHaveBeenCalledWith('qa-speaker-a')
  })

  it('returns the focus only for the admitted trigger that really lost it to the body', async () => {
    const lost = focused()
    await check(async () => {}).run(lost, true)
    expect(lost.focus).toHaveBeenCalledTimes(1)

    active.current = { id: 'qa-independent' }
    const independent = trigger()
    await check(async () => {}).run(independent, true)
    expect(independent.focus).not.toHaveBeenCalled()

    active.current = body
    const disconnected = trigger(false)
    await check(async () => {}).run(disconnected, true)
    expect(disconnected.focus).not.toHaveBeenCalled()

    const unfocusedIntent = trigger()
    await check(async () => {}).run(unfocusedIntent, false)
    expect(unfocusedIntent.focus).not.toHaveBeenCalled()
  })

  it('invalidates a held run so a late settle writes no status and hands no focus off', async () => {
    let release: (() => void) | undefined
    const running = createSpeakerCheck({ outputId: () => 'qa-speaker-a', play: () => new Promise<void>(resolve => { release = resolve }) })
    const element = focused()
    const admitted = running.run(element, true)
    running.stop()
    release?.()
    await admitted
    expect(running.status.value).toBe(SPEAKER_PENDING)
    expect(element.focus).not.toHaveBeenCalled()
  })
})