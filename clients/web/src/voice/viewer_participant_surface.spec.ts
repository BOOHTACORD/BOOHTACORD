import { describe, expect, it, vi } from 'vitest'
import { createViewerSurfaceEntry } from './viewer_participant_surface'
import type { ParticipantMenuAnchor } from '../workspace/participant_menu/menu_surface'
import type { VoiceVolumeParticipant } from './voice_volume_controls'

/** The viewer's participant-surface entries (issue #963 U09 B, Web packet 8 drawer follow-up): the
 * stage's fullscreen element excludes everything teleported beside the app root — the accepted
 * participant menu and the members drawer included — so an entry opened from the viewer strip
 * releases the stage's fullscreen first (the viewer's own fullscreen control, never a second
 * mechanism) and only then reaches the surface. Outside fullscreen the entry forwards unchanged,
 * and a failed stage release refuses before any side effect — an invisible surface never opens. */
const anchor: ParticipantMenuAnchor = { x: 12, y: 34, anchorRect: null, initiator: null }
const participant = { accountId: 'qa-member', deafened: false, id: 'qa-session-member', microphoneMuted: false, name: 'member', speaking: false, volume: 100, token: null } as VoiceVolumeParticipant
const initiator = {} as HTMLElement

function entry(over: { fullscreen?: boolean; released?: boolean } = {}) {
  const releaseStage = vi.fn(async () => over.released ?? true)
  const emitMenu = vi.fn()
  const emitProfile = vi.fn()
  const viewer = createViewerSurfaceEntry({ isStageFullscreen: () => over.fullscreen ?? false, releaseStage, emitMenu, emitProfile })
  return { viewer, releaseStage, emitMenu, emitProfile }
}

describe('viewer participant surface entry', () => {
  it('forwards the menu entry unchanged while the stage is not fullscreen', async () => {
    const { viewer, releaseStage, emitMenu } = entry()
    await viewer.menu(participant, anchor)
    expect(emitMenu).toHaveBeenCalledOnce()
    expect(emitMenu).toHaveBeenCalledWith(participant, anchor)
    expect(releaseStage).not.toHaveBeenCalled()
  })

  it('forwards the profile entry unchanged while the stage is not fullscreen', async () => {
    const { viewer, releaseStage, emitProfile } = entry()
    await viewer.profile('qa-member', initiator)
    expect(emitProfile).toHaveBeenCalledOnce()
    expect(emitProfile).toHaveBeenCalledWith('qa-member', initiator)
    expect(releaseStage).not.toHaveBeenCalled()
  })

  it('releases the stage fullscreen before the menu entry reaches the surface', async () => {
    const { viewer, releaseStage, emitMenu } = entry({ fullscreen: true })
    await viewer.menu(participant, anchor)
    expect(releaseStage).toHaveBeenCalledOnce()
    expect(emitMenu).toHaveBeenCalledWith(participant, anchor)
  })

  it('releases the stage fullscreen before the profile entry reaches the surface', async () => {
    const { viewer, releaseStage, emitProfile } = entry({ fullscreen: true })
    await viewer.profile('qa-member', initiator)
    expect(releaseStage).toHaveBeenCalledOnce()
    expect(emitProfile).toHaveBeenCalledWith('qa-member', initiator)
  })

  it('refuses the entry when the stage release fails, leaving no surface open', async () => {
    const { viewer, emitMenu, emitProfile } = entry({ fullscreen: true, released: false })
    await viewer.menu(participant, anchor)
    await viewer.profile('qa-member', initiator)
    expect(emitMenu).not.toHaveBeenCalled()
    expect(emitProfile).not.toHaveBeenCalled()
  })
})