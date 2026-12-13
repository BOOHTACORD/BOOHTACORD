// Issue #648 reconnect regression.
import {describe,expect,it} from 'vitest'
import {screenPublisherEventHandlers} from './events'
import type {ScreenPublisherPort} from './types'

type Track = { mediaStreamTrack: { readyState: 'live' | 'ended' } }
const liveTrack = (): Track => ({ mediaStreamTrack: { readyState: 'live' } })

// Mirrors the owned LiveKit port contract: stopForMediaReconnect notifies the
// registered ended listeners only for a current live screen, and expected
// unpublishes never re-notify them (no duplicate owner action).
function fakePort(current?: Track) {
  const state = { track: current }
  const ended = new Set<() => void>(), expected = new WeakSet<Track>()
  const port = {
    currentTrack: () => state.track,
    unpublish: async (track: Track) => { expected.add(track); state.track = undefined },
    onEnded: (listener: () => void) => { ended.add(listener); return () => ended.delete(listener) },
    trackUnpublished: (track?: Track) => {
      if (track && expected.delete(track)) return true
      if (track && track.mediaStreamTrack.readyState === 'live') return true
      for (const listener of ended) listener()
      return false
    },
    stopForMediaReconnect: () => {
      const track = state.track
      if (!track || track.mediaStreamTrack.readyState !== 'live') return
      for (const listener of ended) listener()
    },
  }
  return { port: port as unknown as ScreenPublisherPort<Track>, ended, state }
}

function recordingGuard() {
  const calls: string[] = []
  return { calls, suspend: () => calls.push('suspend'), resume: () => calls.push('resume'), stop: () => calls.push('stop') }
}

describe('screen publisher reconnect events', () => {
  it('full reconnect suspends the profile guard and stops the active screen once', () => {
    const { port, ended } = fakePort(liveTrack())
    let ownerActions = 0
    ended.add(() => { ++ownerActions })
    const guard = recordingGuard()
    const handlers = screenPublisherEventHandlers(port, 'screen', guard)
    handlers.mediaReconnecting()
    expect(guard.calls).toEqual(['suspend'])
    expect(ownerActions).toBe(1)
  })

  it('signal-only reconnect keeps the existing suspend-only behavior', () => {
    const { port, ended } = fakePort(liveTrack())
    let ownerActions = 0
    ended.add(() => { ++ownerActions })
    const guard = recordingGuard()
    const handlers = screenPublisherEventHandlers(port, 'screen', guard)
    handlers.reconnecting()
    expect(guard.calls).toEqual(['suspend'])
    expect(ownerActions).toBe(0)
  })

  it('stops the screen before republish without duplicating the owner ended action', () => {
    const track = liveTrack()
    const { port, ended, state } = fakePort(track)
    let ownerActions = 0
    ended.add(() => {
      ++ownerActions
      track.mediaStreamTrack.readyState = 'ended'
      void port.unpublish(track, true)
    })
    const guard = recordingGuard()
    const handlers = screenPublisherEventHandlers(port, 'screen', guard)
    handlers.mediaReconnecting()
    expect(ownerActions).toBe(1)
    expect(state.track).toBeUndefined()
    handlers.unpublished({ source: 'screen', videoTrack: track })
    handlers.reconnected()
    expect(ownerActions).toBe(1)
    expect(guard.calls).toEqual(['suspend', 'resume'])
  })

  it('keeps guard stop semantics for unexpected ended unpublish and disconnect', () => {
    const { port } = fakePort()
    const guard = recordingGuard()
    const handlers = screenPublisherEventHandlers(port, 'screen', guard)
    handlers.reconnecting(); handlers.reconnected()
    handlers.unpublished({ source: 'screen', videoTrack: { mediaStreamTrack: { readyState: 'ended' } } })
    handlers.disconnected()
    expect(guard.calls).toEqual(['suspend', 'resume', 'stop', 'stop'])
  })

  it('does not notify the owner when no current live screen exists', () => {
    const guard = recordingGuard()
    let ownerActions = 0
    const absent = fakePort()
    absent.ended.add(() => { ++ownerActions })
    screenPublisherEventHandlers(absent.port, 'screen', guard).mediaReconnecting()
    const dead = fakePort({ mediaStreamTrack: { readyState: 'ended' } })
    dead.ended.add(() => { ++ownerActions })
    screenPublisherEventHandlers(dead.port, 'screen', guard).mediaReconnecting()
    expect(ownerActions).toBe(0)
    expect(guard.calls).toEqual(['suspend', 'suspend'])
  })

  it('tolerates ports without the optional media reconnect stop method', () => {
    const guard = recordingGuard()
    screenPublisherEventHandlers({} as ScreenPublisherPort<Track>, 'screen', guard).mediaReconnecting()
    expect(guard.calls).toEqual(['suspend'])
  })
})
