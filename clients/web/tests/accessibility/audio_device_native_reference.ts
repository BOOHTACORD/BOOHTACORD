import { expect, type Page } from '@playwright/test'

// The audio-device-check action row rebuilt from the exact pre-migration markup, so every geometry
// assertion compares the migrated control against a native reference measured in the SAME browser.
// These content-sized buttons take their width from the platform font metrics: Windows Chromium and
// Linux Inter Variable size them differently and the desktop row even wraps on one platform and not
// the other, so a box pinned from one Chromium is not a portable invariant. The clone keeps the real
// row's class, width, gap, typography, scope attributes and ancestor context and carries the
// original gc-button classes, icons and idle labels; it is inert, hidden, out of flow and removed
// inside the same synchronous evaluation, so it can never take focus, run a handler, touch Vue
// state, paint or shift the layout under test.
export interface RowBox { x: number; y: number; width: number; height: number }

interface NativeControl { key: 'microphone' | 'speaker'; className: string; label: string; icon: string }

export interface AudioDeviceGeometry {
  rowWidth: number
  referenceWidth: number
  native: Record<'microphone' | 'speaker', RowBox>
  migrated: Record<'microphone' | 'speaker', RowBox>
  labels: Record<'microphone' | 'speaker', string>
  classes: Record<'microphone' | 'speaker', string>
}

// The two original native controls of HEAD clients/web/src/voice/AudioDeviceCheck.vue: their
// classes, their inline SVG icons and their idle label text, verbatim from that source.
export const NATIVE_CONTROLS: NativeControl[] = [
  { key: 'microphone', className: 'gc-button gc-button--secondary', label: 'Проверить микрофон', icon: '<rect x="9" y="2" width="6" height="12" rx="3"/><path d="M5 10v2a7 7 0 0 0 14 0v-2M12 19v3M8 22h8"/>' },
  { key: 'speaker', className: 'gc-button gc-button--ghost', label: 'Тестовый звук', icon: '<path d="m11 5-6 4H2v6h3l6 4V5ZM15 8a6 6 0 0 1 0 8M18 5a10 10 0 0 1 0 14"/>' },
]

function measureRow(controls: NativeControl[]): AudioDeviceGeometry {
  const row = document.querySelector('.audio-device-check__actions') as HTMLElement | null
  const migrated = row ? [...row.querySelectorAll('button')] : []
  if (!row || !row.parentElement || migrated.length !== 2) throw new Error('the audio-device-check actions row is missing')
  const rowBox = row.getBoundingClientRect()
  const clone = row.cloneNode(false) as HTMLElement
  clone.setAttribute('aria-hidden', 'true')
  clone.setAttribute('inert', '')
  clone.style.cssText = `position: absolute; left: 0; top: 0; margin: 0; visibility: hidden; pointer-events: none; box-sizing: border-box; width: ${rowBox.width}px;`
  const native = controls.map((control, index) => {
    const button = document.createElement('button')
    button.type = 'button'
    button.tabIndex = -1
    button.className = control.className
    for (const name of migrated[index].getAttributeNames()) if (name.startsWith('data-v-')) button.setAttribute(name, migrated[index].getAttribute(name) as string)
    button.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true">${control.icon}</svg>${control.label}`
    clone.appendChild(button)
    return button
  })
  row.parentElement.appendChild(clone)
  try {
    const cloneBox = clone.getBoundingClientRect()
    // Both sides are reduced to offsets from their own row's top-left, so the comparison survives
    // any scroll the page performs between two calls and still reports a wrap as a different y.
    const relative = (origin: DOMRect, element: Element): RowBox => {
      const box = element.getBoundingClientRect()
      return { x: box.x - origin.x, y: box.y - origin.y, width: box.width, height: box.height }
    }
    return {
      rowWidth: rowBox.width,
      referenceWidth: cloneBox.width,
      native: { microphone: relative(cloneBox, native[0]), speaker: relative(cloneBox, native[1]) },
      migrated: { microphone: relative(rowBox, migrated[0]), speaker: relative(rowBox, migrated[1]) },
      labels: { microphone: native[0].textContent as string, speaker: native[1].textContent as string },
      classes: { microphone: native[0].className, speaker: native[1].className },
    }
  } finally {
    clone.remove()
  }
}

// One synchronous evaluation measures the migrated row and the native clone together, so both sides
// share one layout pass and one scroll state and the clone is gone before the call returns. The
// reference is proven to be a real, correctly labelled, correctly classed control measured at the
// real row width before any test is allowed to compare against it.
export async function audioDeviceGeometry(page: Page): Promise<AudioDeviceGeometry> {
  const measured = await page.evaluate(measureRow, NATIVE_CONTROLS)
  for (const control of NATIVE_CONTROLS) {
    const box = measured.native[control.key]
    expect(box.width, `the same-browser ${control.key} reference has a real width`).toBeGreaterThan(0)
    expect(box.height, `the same-browser ${control.key} reference has a real height`).toBeGreaterThan(0)
    expect(measured.labels[control.key], `the ${control.key} reference keeps the original idle label`).toBe(control.label)
    expect(measured.classes[control.key], `the ${control.key} reference keeps the original native class`).toBe(control.className)
  }
  expect(measured.referenceWidth, 'the reference row is measured at the real row width').toBeCloseTo(measured.rowWidth, 6)
  return measured
}