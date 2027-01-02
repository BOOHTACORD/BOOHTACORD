import { expect, it } from 'vitest'
import { VoiceVolumePreferences } from './preferences'

function pair() {
  const memory = new Map<string, string>()
  const local = {
    getItem: (key: string) => memory.get(key) ?? null,
    setItem: (key: string, value: string) => { memory.set(key, value) },
  }
  const open = () => {
    const preferences = new VoiceVolumePreferences(local)
    preferences.bind('owner')
    return preferences
  }
  return { open, memory }
}

it.each([false, true])('preserves independent writes from two old bindings, reverse=%s', reverse => {
  const { open } = pair()
  const a = open(), b = open()
  a.setParticipant('first', 25)
  b.setParticipant('second', 80)
  for (const writer of reverse ? [b, a] : [a, b]) writer.flush()
  const result = open()
  expect([result.participant('first'), result.participant('second')]).toEqual([25, 80])
})

it('merges voice with screen and uses the last flushed voice and memory pair', () => {
  const { open } = pair()
  const a = open(), b = open()
  b.setScreen('first', 70)
  a.setParticipant('first', 25)
  a.setParticipant('first', 0)
  a.flush()
  b.flush()
  const result = open()
  expect(result.participant('first')).toBe(0)
  result.restoreParticipant('first')
  expect(result.participant('first')).toBe(25)
  expect(result.screen('first')).toBe(70)
  result.flush()
  b.setParticipant('first', 60)
  b.flush()
  expect(open().participant('first')).toBe(60)
  a.resetParticipant('first')
  a.flush()
  expect(open().screen('first')).toBe(70)
  expect(open().participant('first')).toBe(100)
})

it('does not reintroduce a legacy value or pending writes after a global reset in another tab', () => {
  const { open, memory } = pair()
  memory.set('voice-volume:v1:owner:first', JSON.stringify({ participant: 25, screen: 45 }))
  const a = open(), b = open()
  expect(a.participant('first')).toBe(25)
  a.setParticipant('second', 80)
  b.reset()
  a.flush()
  const fresh = open()
  expect(fresh.participant('first')).toBe(100)
  expect(fresh.participant('second')).toBe(100)
  a.setScreen('first', 50)
  a.unbind()
  expect(open().participant('first')).toBe(100)
  expect(open().screen('first')).toBe(50)
})
