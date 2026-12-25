import { expect, type Locator, type Page } from '@playwright/test'

// The busy swap renames the control, so the idle-name handle cannot track it while held; the
// stable native playback button carries the pending accessible and visible busy label plus the
// native disabled gate. The shared ActionButton's actual accessible busy label is asserted as-is
// and is never overridden by a static idle aria-label.
export async function assertAudioPlaybackReset(page: Page, control: Locator): Promise<void> {
  const held = page.locator('.audio-playback-section button')
  await control.press('Enter')
  await expect(held).toHaveAccessibleName('Сбрасываем громкость…')
  await expect(held.locator('.action-button__label:not(.action-button__label--hidden)')).toHaveText('Сбрасываем громкость…')
  await expect(held).toHaveAttribute('aria-busy', 'true')
  await expect(held).toBeDisabled()
  await expect(held).toBeEnabled()
  await expect(page.getByTestId('action')).toHaveText('reset')
}