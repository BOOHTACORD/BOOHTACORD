import { writeFile, stat } from 'node:fs/promises'
import { join } from 'node:path'
import { expect } from '../../client_lifecycle/request.mjs'

export function tempoBarriers(directory) {
  if (!directory) return null
  async function signal(name, acknowledgment) {
    await writeFile(join(directory, name), '', { flag: 'wx' })
    const marker = join(directory, acknowledgment)
    await expect.poll(async () => {
      try {
        return (await stat(marker)).isFile()
      } catch (error) {
        if (error.code !== 'ENOENT') throw error
        return false
      }
    }, { timeout: 24000 }).toBe(true)
  }
  return {
    cut: () => signal('cut', 'paused'),
    accepted: () => signal('accepted', 'restored'),
  }
}
