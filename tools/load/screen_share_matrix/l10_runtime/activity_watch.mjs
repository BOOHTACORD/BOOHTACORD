import assert from 'node:assert/strict'
import { prepareRoomActivity } from '../../voice_deployment/activity.mjs'

export async function mixedSampling({ pages, dataset, targetIndex, sampleRoom, event }) {
  const listenerIndex = targetIndex === 1 ? 2 : 1
  const send = await prepareRoomActivity(
    pages[0], pages[listenerIndex], dataset.Accounts[0], dataset.Accounts[listenerIndex], dataset.Text,
  )
  const totals = {
    steady: { rounds: 0, textMessages: 0, dmMessages: 0 },
    soak: { rounds: 0, textMessages: 0, dmMessages: 0 },
  }
  function sample(window) {
    return async () => {
      const [actors, activity] = await Promise.all([sampleRoom(), send()])
      assert.deepEqual(activity, { textMessages: 1, dmMessages: 1 })
      const counts = totals[window]
      counts.rounds += 1
      counts.textMessages += activity.textMessages
      counts.dmMessages += activity.dmMessages
      event({ kind: 'activity', window, round: counts.rounds, ...activity })
      return actors
    }
  }
  return { sample, totals }
}
