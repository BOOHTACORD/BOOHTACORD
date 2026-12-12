import { rename, stat, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { expect } from '../../client_lifecycle/request.mjs'

export async function writeSync(sync, name, payload) {
  const pending = join(sync, name + '.tmp')
  await writeFile(pending, JSON.stringify(payload), { flag: 'wx' })
  await rename(pending, join(sync, name))
}

export async function waitForSync(sync, name, timeout = 30000) {
  await expect.poll(async () => stat(join(sync, name)).then(file => file.isFile(), () => false), { timeout }).toBe(true)
}

export async function holdCursorFault(sync, { channel, reader, baseline, target, control }) {
  await writeSync(sync, 'beforeFault.json', { channel, reader, baseline, target })
  await waitForSync(sync, 'fault-ready')
  control.release()
  await expect.poll(() => control.reply?.status ?? null, { timeout: 15000 }).not.toBeNull()
  if (control.reply.status !== 500 || control.reply.code !== 'INTERNAL') throw new Error('unexpected-cursor-reply')
  await writeSync(sync, 'after500.json', { channel, reader, baseline, target })
  await waitForSync(sync, 'db-verified')
}
