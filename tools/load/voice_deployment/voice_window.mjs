import { setTimeout as delay } from 'node:timers/promises'
import { snapshot, summarize } from './generator/usage.mjs'
import { sampleVoice, verifyVoiceWindow } from './audio.mjs'

async function sampleAll(pages) {
  return new Map(await Promise.all(
    [...pages].map(async ([ordinal, page]) => [ordinal, await sampleVoice(page)]),
  ))
}

export async function observeWindow({ pages, rooms, singleRoom, windowMs, runActivity, reconnect, reconnectOrdinal }) {
  const browser = pages.values().next().value.context().browser()
  const first = await snapshot(browser)
  const before = await sampleAll(pages)
  const start = performance.now()
  const monotonicStartMs = Number(process.hrtime.bigint() / 1000000n)
  const wallStartMs = Date.now()
  let messageCounts
  let recovery
  if (reconnect) {
    // The activity starts after the selected listener's old transport closes.
    let cutObserved
    const cut = new Promise(resolve => { cutObserved = resolve })
    ;[, messageCounts, recovery] = await Promise.all([
      delay(windowMs), cut.then(runActivity), reconnect(pages.get(reconnectOrdinal), cutObserved),
    ])
  } else {
    [, messageCounts] = await Promise.all([delay(windowMs), runActivity?.()])
  }
  const after = await sampleAll(pages)
  const wallElapsedMs = Date.now() - wallStartMs
  const monotonicEndMs = Number(process.hrtime.bigint() / 1000000n)
  const elapsedMs = Math.round(performance.now() - start)
  const media = verifyVoiceWindow(rooms, before, after, reconnect ? reconnectOrdinal : undefined, singleRoom)
  const generator = summarize(first, await snapshot(browser), before, after, reconnectOrdinal)
  return { generator, elapsedMs, monotonicStartMs, monotonicEndMs, wallElapsedMs, ...media, ...messageCounts, recovery }
}
