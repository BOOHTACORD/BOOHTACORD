import assert from 'node:assert/strict'
import { expect } from '../../../qa/client_lifecycle/request.mjs'
import { openViewerPanel } from '../../../qa/critical_client_acceptance/select_stream.mjs'
import { observeScreenPreviewHealth, verifyScreenPreviewOutage } from '../../../qa/critical_client_acceptance/screen_preview_outage.mjs'
import { verifyReconnect } from './reconnect.mjs'
import { sampleScreen } from './screens.mjs'

// The single owned reconnect fault: baseline the routed target and the read-only control after
// selection, then let the verified helper prove one new signaling socket, unchanged admission,
// closed old transport, restored selection and an unaffected control before the soak window ends.
export async function runReconnectFault({ witness, control, publisherLogin }) {
  assert.ok(witness && control && witness !== control, 'l10-faults: distinct target and control witnesses are required')
  await Promise.all([witness.markConnectedPeers(), control.markConnectedPeers()])
  return verifyReconnect(witness, control, publisherLogin)
}

// Prepare the viewer before the soak so the scheduled event starts at its offset.
export async function preparePreviewOutage(viewer, senderLogin, flow) {
  await viewer.bringToFront()
  await openViewerPanel(viewer, 'streams')
  const card = viewer.getByTestId('stream-select').filter({ has: viewer.getByText(`Экран ${senderLogin}`, { exact: true }) })
  const leaseId = await card.getAttribute('data-screen-preview-lease')
  assert.ok(leaseId, 'l10-faults: the affected rail card exposes no preview lease')
  const health = observeScreenPreviewHealth(viewer, leaseId)
  const image = card.locator('img')
  try {
    await card.scrollIntoViewIfNeeded()
    console.log('stage=l10-preview-baseline-card-visible')
    await expect.poll(async () => await image.isVisible() && health.observations.some(item => item.status === 200 && item.authenticated && item.jpeg),
      { timeout: 45000 }).toBe(true)
    console.log(JSON.stringify({ stage: 'l10-preview-baseline-authenticated-jpeg', flow: flow?.(leaseId) }))
    return { image, health }
  } catch (error) {
    const geometry = await card.evaluate(node => {
      const rect = node.getBoundingClientRect()
      return { documentVisible: document.visibilityState === 'visible', inViewport: rect.bottom > 0 && rect.top < innerHeight && rect.right > 0 && rect.left < innerWidth,
        imageCount: node.querySelectorAll('img').length }
    }).catch(() => null)
    console.log(JSON.stringify({ stage: 'l10-preview-baseline-failed', geometry, flow: flow?.(leaseId),
      observations: health.observations.map(({ status, authenticated, jpeg }) => ({ status, authenticated, jpeg })) }))
    health.close()
    throw error
  }
}

export async function runPreviewOutageFault({ viewer, sender, control, senderLogin, preview }) {
  const { image, health } = preview
  const controlSamples = []
  try {
    await expect(viewer.locator('.screen-stage-label:visible')).toContainText(`Экран ${senderLogin}`)
    const result = await verifyScreenPreviewOutage(viewer, sender, health, {
      image,
      sampleControl: async () => {
        const sample = await sampleScreen(control)
        controlSamples.push(sample)
        return sample
      },
    })
    assert.equal(result.activations, 1)
    assert.ok(result.recoveredRevision > result.baselineRevision)
    assert.ok(controlSamples.length >= 2 && controlSamples.at(-1).decoded > controlSamples[0].decoded &&
      controlSamples.at(-1).rendered > controlSamples[0].rendered)
    await viewer.getByRole('button', { name: 'Закрыть панель просмотра', exact: true }).click()
    await expect(viewer.locator('.screen-stage-label:visible')).toContainText(`Экран ${senderLogin}`)
    const retained = await sampleScreen(viewer)
    await expect.poll(async () => (await sampleScreen(viewer)).rendered).toBeGreaterThan(retained.rendered)
    return result
  } finally {
    health.close()
  }
}

export async function runScheduledFault(fault, context) {
  if (fault.kind === 'single-reconnect') {
    assert.ok(context.witness && context.control && context.witness !== context.control, 'l10-faults: reconnect witnesses are missing')
    return runReconnectFault({ witness: context.witness, control: context.control, publisherLogin: context.publisherLogin })
  }
  assert.equal(fault.kind, 'preview-endpoint-unavailable', 'l10-faults: unknown fault kind')
  return runPreviewOutageFault({ viewer: context.viewerPage, sender: context.senderPage, control: context.controlPage,
    senderLogin: context.previewPublisherLogin, preview: context.preview })
}
