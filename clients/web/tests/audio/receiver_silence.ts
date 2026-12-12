interface Reading { samples: number; peak: number; nonfinite: number; missingSamples: number }

/** Distinguish a decoded transport tail from sustained silence; never retry the test. */
export async function awaitReceiverSilence(read: () => Reading[]) {
  const settling: Reading[] = [], muted: Reading[] = [], started = Date.now()
  while (Date.now() - started < 1000) {
    for (const reading of read()) {
      const realQuietWindow = Number.isFinite(reading.samples) && reading.samples >= 4800
        && reading.missingSamples === 0 && reading.nonfinite === 0
        && Number.isFinite(reading.peak) && reading.peak >= 0 && reading.peak < .0001
      if (realQuietWindow) muted.push(reading)
      else { settling.push(...muted, reading); muted.length = 0 }
    }
    if (muted.length >= 3) return { settling: [...settling, ...muted.slice(0, -3)], muted: muted.slice(-3) }
    await new Promise(resolve => setTimeout(resolve, 20))
  }
  throw new Error('Receiver did not reach three real silent windows within 1000ms')
}
