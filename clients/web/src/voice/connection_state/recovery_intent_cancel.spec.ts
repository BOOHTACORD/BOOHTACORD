import { expect, it, vi } from 'vitest'
import { VoiceRecoveryLoop, type VoiceRecoveryTarget } from './recovery'

it('cancels the exact outstanding recovery intent on Leave', () => {
  const cancelIntent = vi.fn()
  const loop = new VoiceRecoveryLoop(async () => 'retry', () => {}, () => 0, undefined, cancelIntent)
  const target: VoiceRecoveryTarget = {channelId:'voice-1',leaseId:'old',joinMode:'listener',deafened:false,intentId:'request-1'}
  loop.start(target)
  loop.cancel('user')
  expect(cancelIntent).toHaveBeenCalledOnce()
  expect(cancelIntent).toHaveBeenCalledWith('request-1', 'voice-1')
})
