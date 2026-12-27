import { readFileSync, readdirSync } from 'node:fs'

// CDP reports processes for this Playwright-owned browser only. Do not retain
// process IDs, URLs, paths, command lines or per-account data in the report.
function procTotals(processes, measure) {
  if (process.platform !== 'linux') return null
  let sum = 0
  for (const id of processes.keys()) {
    try {
      const value = measure('/proc/' + id)
      if (!Number.isSafeInteger(value) || value < 0) return null
      sum += value
    } catch { return null }
  }
  return sum
}

export async function snapshot(browser) {
  const session = await browser.newBrowserCDPSession()
  try {
    const { processInfo } = await session.send('SystemInfo.getProcessInfo')
    const time = performance.now()
    const { user, system } = process.cpuUsage()
    const processes = new Map()
    for (const { id, cpuTime } of processInfo) {
      if (!Number.isSafeInteger(id) || id <= 0 || !Number.isFinite(cpuTime)
          || cpuTime < 0 || processes.has(id)) throw new Error('invalid-browser-process')
      processes.set(id, cpuTime * 1000)
    }
    if (!processes.size) throw new Error('missing-browser-process')
    return {
      time, processes, node: (user + system) / 1000, nodeRss: process.memoryUsage.rss(),
      browserRss: procTotals(processes, path => {
        const match = /^VmRSS:\s+(\d+) kB$/m.exec(readFileSync(path + '/status', 'utf8'))
        return Number(match?.[1]) * 1024
      }),
      browserFds: procTotals(processes, path => readdirSync(path + '/fd').length),
    }
  } finally {
    await session.detach()
  }
}

function chromiumCpu(before, after) {
  let count = 0, ms = 0
  for (const [id, cpu] of before) {
    if (!after.has(id) || after.get(id) < cpu) continue
    count++
    ms += after.get(id) - cpu
  }
  const total = Math.round(ms)
  return {
    chromium_processes_start: before.size, chromium_matched: count,
    chromium_matched_cpu_ms: total,
    chromium_cpu_ms: count === before.size && count === after.size ? total : null,
  }
}

export function summarize(first, last, before, after, reconnectOrdinal) {
  let tx = 0, rx = 0, actors = 0
  for (const [ordinal, initial] of before) {
    // The replacement peer starts its RTP counters again at zero.
    if (ordinal === reconnectOrdinal) continue
    const final = after.get(ordinal)
    const sent = final.txBytes - initial.txBytes
    const received = final.rxBytes - initial.rxBytes
    if (![sent, received].every(n => Number.isSafeInteger(n) && n >= 0)) throw new Error('invalid-rtp-bytes')
    tx += sent
    rx += received
    actors++
  }
  return {
    interval_ms: Math.round(last.time - first.time),
    ...chromiumCpu(first.processes, last.processes),
    node_cpu_ms: Math.round(last.node - first.node),
    chromium_processes_end: last.processes.size,
    chromium_rss_end_bytes: last.browserRss,
    chromium_fds_end: last.browserFds,
    node_rss_end_bytes: last.nodeRss,
    rtp_actors: actors, rtp_tx_bytes: tx, rtp_rx_bytes: rx,
  }
}
