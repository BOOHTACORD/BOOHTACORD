// The native controlled kick boundary's stage restoration (issue #963 U09 B): the roster detour
// left the sender's members drawer open and its outside pointerdown dismissed the participants
// panel; restore both through the drawer's real scrim and the viewer's real toggle before
// returning, so the strip affordance that follows finds the stage exactly as the sequence left
// it. The real controls answer — no state is copied and no shortcut is taken — and the restored
// surface is asserted before the step reports success: a drawer that is not open has nothing to
// close, and the participants panel must really be visible afterwards.
import { expect } from '../client_lifecycle/request.mjs'
import { openViewerPanel } from './select_stream.mjs'

export async function restoreKickStage(a, rail) {
  if (await rail.isVisible()) {
    const scrim = a.locator('.drawer-scrim')
    await expect(scrim).toBeVisible()
    const viewport = a.viewportSize() ?? { width: 1280, height: 720 }
    await scrim.click({ position: { x: 8, y: Math.max(8, Math.min(viewport.height / 2, viewport.height - 8)) } })
    await expect(rail).toBeHidden()
  }
  await openViewerPanel(a, 'participants')
  await expect(a.getByTestId('viewer-participants')).toBeVisible()
  console.log('stage=roster-kick-boundary-restored')
}