import type { RtpFields } from './screen_matrix_l01_sampling'

type ActorConnection = { url: string; token: string; publishes: boolean }
export type MatrixOpenOptions = ActorConnection & (
  { subscribeTo: string | null; subscribeToSources?: never } |
  { subscribeTo?: null; subscribeToSources: string[] }
)

export type MatrixSnapshot = {
  connected: boolean; publicationDiscovered: boolean; subscriptionActive: boolean
  identityMatch: boolean; sourceMatch: boolean; outboundFramesEncoded: number
  presentedFrameCallbacks: number; inboundFramesDecoded: number; videoWidth: number; rtp: RtpFields
}

export function allowedSources(options: MatrixOpenOptions): string[] {
  if (options.subscribeTo != null && options.subscribeToSources !== undefined) throw new Error('subscribeTo and subscribeToSources are mutually exclusive')
  const sources = options.subscribeTo != null ? [options.subscribeTo] : options.subscribeToSources ?? []
  if (sources.some(source => typeof source !== 'string' || source.trim() === '')) throw new Error('invalid source identity')
  if (new Set(sources).size !== sources.length) throw new Error('duplicate source in subscribeToSources')
  return sources
}
