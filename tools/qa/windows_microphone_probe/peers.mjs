import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'
import { chromium, origin, expect } from '../client_lifecycle/request.mjs'
import { openActor } from '../../load/voice_deployment/open_actor.mjs'
import { sampleVoice } from '../../load/voice_deployment/audio.mjs'

const browsers = []
const pages = []
async function advancing() {
  const snapshot = () => Promise.all(pages.map(page => sampleVoice(page)))
  const before = await snapshot()
  await delay(2000)
  const after = await snapshot()
  for (const [i, row] of after.entries()) {
    for (const field of ['packetsSent', 'packetsReceived', 'samplesReceived', 'audioEnergy']) {
      if (!(row[field] > before[i][field])) throw new Error('inactive audio')
    }
  }
}

let stage = 'prepare'
try {
  if (origin !== 'https://localhost:4810' || process.stdin.isTTY || process.env.QA_PRIVATE_PIPE !== '1') {
    throw new Error('loopback required')
  }
  const { work, accounts, room, tones } = JSON.parse(readFileSync(0, 'utf8'))
  if (accounts.length !== 2 || tones.length !== 2 || tones[0] === tones[1]) throw new Error('two tones required')
  for (const [i, actor] of accounts.entries()) {
    stage = 'join'
    const browser = await chromium.launch({ headless: true, args: [
      '--allow-loopback-in-peer-connection', '--use-fake-device-for-media-stream',
      '--use-fake-ui-for-media-stream', '--use-file-for-fake-audio-capture=' + tones[i],
    ] })
    browsers.push(browser)
    const { page } = await openActor(browser, actor, 'LoadVoice0', room, true, i + 1)
    pages.push(page)
  }
  stage = 'audio'
  await expect.poll(async () => (await sampleVoice(pages[0])).audioEnergy).toBeGreaterThan(0)
  await advancing()
  writeFileSync(join(work, 'ready'), 'ready', { flag: 'wx' })
  const deadline = Date.now() + 30 * 60 * 1000
  while (!existsSync(join(work, 'stop'))) {
    if (Date.now() > deadline) throw new Error('fixture deadline')
    await delay(250)
  }
  await advancing()
  stage = 'leave'
  for (const page of pages) {
    await page.getByTestId('voice-dock').getByRole('button', {
      name: 'Выйти из голосового канала', exact: true,
    }).click()
    await expect(page.getByTestId('voice-dock')).toBeHidden()
  }
} catch {
  process.stderr.write('peer-' + stage)
  process.exitCode = 1
} finally {
  await Promise.all(browsers.map(browser => browser.close()))
}
