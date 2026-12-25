import { writeFileSync } from 'node:fs'
import { test } from '@playwright/test'
import { createPermissions, mountAdminTopology, mountConfirmation, mountCreateForm, openCreateDialog, selectTextChannel } from './action_button_fixture'
import { assertEdgeContract } from './edge_contract_fixture'

// Beyond text, every state must keep a qualifying visible boundary: the control fill or border
// against the actually composited adjacent surface (create footer on the sidebar, confirmation
// on the raised surface, admin danger form on the admin surface) must clear 3:1, normal/hover/
// pressed must stay discernible and the painted ring must clear 3:1. Measured on resolved
// styles of the real controls in all four states.

test('the create dialog footer keeps qualifying boundaries and discernible states for both variants', async ({ page }, testInfo) => {
  await mountCreateForm(page, { categories: [{ id: 'qa-category', name: 'QA раздел', position: 0, channels: [] }], permissions: { ...createPermissions, 'category.create': false } })
  const dialog = await openCreateDialog(page, 'channel')
  const submit = dialog.getByRole('button', { name: 'Создать канал', exact: true })
  const cancel = dialog.getByRole('button', { name: 'Отмена', exact: true })
  const metrics = { primary: await assertEdgeContract(submit, page, 'create-primary'), secondary: await assertEdgeContract(cancel, page, 'create-secondary') }
  await page.screenshot({ path: testInfo.outputPath('create-edge-states.png') })
  writeFileSync(testInfo.outputPath('create-edge-contrast.json'), JSON.stringify(metrics, null, 2))
})

test('the shared confirmation keeps qualifying boundaries and discernible states for both variants', async ({ page }, testInfo) => {
  await mountConfirmation(page)
  await page.getByRole('button', { name: 'Архивировать канал', exact: true }).click()
  const dialog = page.getByRole('dialog', { name: 'Подтвердите действие', exact: true })
  const confirm = dialog.getByRole('button', { name: 'Архивировать', exact: true })
  const cancel = dialog.getByRole('button', { name: 'Отмена', exact: true })
  const metrics = { destructive: await assertEdgeContract(confirm, page, 'confirm-destructive'), secondary: await assertEdgeContract(cancel, page, 'confirm-secondary') }
  writeFileSync(testInfo.outputPath('confirmation-edge-contrast.json'), JSON.stringify(metrics, null, 2))
})

test('the admin danger destructive submit keeps a qualifying boundary on the admin surface', async ({ page }, testInfo) => {
  await mountAdminTopology(page)
  await selectTextChannel(page)
  const submit = page.locator('.admin-topology-danger .admin-topology-form > button[type=submit]')
  const metrics = await assertEdgeContract(submit, page, 'admin-destructive')
  writeFileSync(testInfo.outputPath('admin-edge-contrast.json'), JSON.stringify(metrics, null, 2))
})