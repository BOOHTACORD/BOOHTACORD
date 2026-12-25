// The viewer's participant-surface entries (issue #963 U09 B, Web packet 8 drawer follow-up): the
// accepted participant menu and the members drawer are presented beside the app root — the
// participant menu teleports to the body, the drawer is a root-level chrome — so while the viewer
// stage itself is the fullscreen element, neither can be seen or reached: an entry opened from the
// strip would strand focus on an invisible surface. This bounded viewer leaf therefore gates every
// strip entry on the stage's live fullscreen state and releases the stage first — through the
// viewer's own fullscreen control supplied by the viewer, never a second mechanism — and only then
// forwards the entry with its real opening anchor. Outside fullscreen the entry forwards unchanged;
// a release the viewer cannot complete refuses before any side effect. The leaf owns no state,
// copies nothing and authorizes nothing: the composition boundary and the panel's single owner
// remain the only surface admission.
import type { ParticipantMenuAnchor } from '../workspace/participant_menu/menu_surface'
import type { VoiceVolumeParticipant } from './voice_volume_controls'

export interface ViewerSurfaceEntryDeps {
  /** The viewer's live stage fullscreen state (its synced fullscreenActive). */
  isStageFullscreen: () => boolean
  /** The viewer's own stage release; resolves true only when the stage is actually released. */
  releaseStage: () => Promise<boolean>
  emitMenu: (participant: VoiceVolumeParticipant, anchor: ParticipantMenuAnchor) => void
  emitProfile: (accountID: string, initiator: HTMLElement) => void
}

export function createViewerSurfaceEntry(deps: ViewerSurfaceEntryDeps) {
  async function canEnterSurface(): Promise<boolean> {
    return !deps.isStageFullscreen() || deps.releaseStage()
  }
  async function menu(participant: VoiceVolumeParticipant, anchor: ParticipantMenuAnchor): Promise<void> {
    if (await canEnterSurface()) deps.emitMenu(participant, anchor)
  }
  async function profile(accountID: string, initiator: HTMLElement): Promise<void> {
    if (await canEnterSurface()) deps.emitProfile(accountID, initiator)
  }
  return { menu, profile }
}