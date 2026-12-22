import { describe, expect, it } from 'vitest'

import { memberPermissionDefaults } from '../../authorization/permission_keys'
import { categoryActions, channelActions, channelMenuActions } from './action_resolver'

describe('member topology action resolver', () => {
  it('shows defaults without exposing destructive actions', () => {
    const permissions = memberPermissionDefaults()
    expect(categoryActions(permissions, true)).toEqual({ createText: true, createVoice: true, delete: false })
    expect(channelActions(permissions, 'VOICE')).toEqual({ delete: false })
  })

  it('keeps the harmless channel menu available while the destructive item stays permission-gated', () => {
    const defaults = memberPermissionDefaults()
    expect(channelMenuActions(defaults, 'TEXT')).toEqual({ open: true, favorite: true, destructive: false })
    expect(channelMenuActions(defaults, 'VOICE')).toEqual({ open: true, favorite: true, destructive: false })
    expect(channelMenuActions(undefined, 'TEXT')).toEqual({ open: true, favorite: true, destructive: false })
    expect(channelMenuActions({ ...defaults, 'channel.text.delete': true }, 'TEXT')).toEqual({ open: true, favorite: true, destructive: true })
    expect(channelMenuActions({ ...defaults, 'channel.voice.delete': true }, 'VOICE')).toEqual({ open: true, favorite: true, destructive: true })
  })
})
