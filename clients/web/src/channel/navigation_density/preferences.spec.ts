import { describe, expect, it, vi } from 'vitest'
import { createNavigationDensity } from './preferences'

describe('workspace navigation density', () => {
  it('defaults to regular and persists only valid settings by origin and account', () => {
    const data = new Map<string, string>()
    const storage = {
      getItem: (key: string) => data.get(key) ?? null,
      setItem: (key: string, value: string) => { data.set(key, value) },
    }
    const first = createNavigationDensity('alice', 'https://one', storage)
    expect(first.value.value).toBe('regular')
    first.select('compact')
    expect(first.value.value).toBe('compact')
    expect(createNavigationDensity('alice', 'https://one', storage).value.value).toBe('compact')
    expect(createNavigationDensity('bob', 'https://one', storage).value.value).toBe('regular')
    expect(createNavigationDensity('alice', 'https://two', storage).value.value).toBe('regular')
    for (const key of data.keys()) data.set(key, 'invalid')
    expect(createNavigationDensity('alice', 'https://one', storage).value.value).toBe('regular')
  })
  it('keeps changes in memory if persistence is unavailable and clears the warning on retry', () => {
    const fail = () => { throw new Error('denied') }
    const setItem = vi.fn().mockImplementationOnce(fail)
    const pref = createNavigationDensity('alice', 'https://one', { getItem: fail, setItem })
    expect(pref.value.value).toBe('regular')
    pref.select('compact')
    expect(pref.value.value).toBe('compact')
    expect(pref.unsaved.value).toBe(true)
    pref.select('regular')
    expect(pref.unsaved.value).toBe(false)
  })
})
