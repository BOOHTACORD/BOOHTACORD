// Compiled-plan loading and actor tokens shared by the fast and phased pilots for profiles L01,
// L02, L04 and L05; validation stays exact for the selected profile and token grants stay at minimum.
// L06/L07 reuse ProfileId and actorToken but load plans through the two-room plan adapter.
import { readFileSync } from 'node:fs'
import { AccessToken } from 'livekit-server-sdk'

export type ProfileId = 'L01' | 'L02' | 'L04' | 'L05' | 'L06' | 'L07'
export type SingleRoomProfileId = Exclude<ProfileId, 'L06' | 'L07'>

const PROFILE_TOPOLOGY: Record<SingleRoomProfileId, { actors: number; publishers: number; subscriptions: number; ring: boolean }> = {
  L01: { actors: 10, publishers: 4, subscriptions: 10, ring: false },
  L02: { actors: 10, publishers: 10, subscriptions: 10, ring: true },
  L04: { actors: 20, publishers: 10, subscriptions: 20, ring: false },
  L05: { actors: 20, publishers: 20, subscriptions: 20, ring: true },
}

export function parseProfileMode(raw: string | undefined): ProfileId {
  if (raw === undefined) return 'L01'
  if (raw !== 'L01' && raw !== 'L02' && raw !== 'L04' && raw !== 'L05' && raw !== 'L06' && raw !== 'L07') throw new Error('SCREEN_MATRIX_PROFILE must be L01, L02, L04, L05, L06 or L07')
  return raw
}

export type Plan = {
  members: string[]; publishers: string[]; edges: [string, string][]
  phasesSeconds: Record<string, unknown>; repeats: unknown
}

export function readPlan(path: string, profile: ProfileId): Plan {
  let plan: any
  try {
    plan = JSON.parse(readFileSync(path, 'utf8'))
  } catch {
    throw new Error(`SCREEN_MATRIX_PLAN must be the UTF-8 JSON plan from planner.py --profile ${profile}`)
  }
  if (plan?.profile?.id !== profile) throw new Error(`plan must be compiled from profile ${profile}`)
  if (profile === 'L06' || profile === 'L07') throw new Error('L06 and L07 plans describe two rooms and must use the two-room plan adapter')
  const rooms = plan.rooms
  if (!Array.isArray(rooms) || rooms.length !== 1) throw new Error('plan must describe exactly one room')
  const room = rooms[0]
  const topology = PROFILE_TOPOLOGY[profile]
  const members = room?.members
  if (!Array.isArray(members) || members.length !== topology.actors || members.some((m: unknown) => typeof m !== 'string')) throw new Error(`plan must contain exactly ${topology.actors} string actors`)
  if (new Set(members).size !== members.length) throw new Error('duplicate actors in plan')
  const publishers = room?.publishers
  if (!Array.isArray(publishers) || publishers.length !== topology.publishers || publishers.some((p: string) => !members.includes(p))) throw new Error(`plan must contain exactly ${topology.publishers} publishers drawn from the membership`)
  if (new Set(publishers).size !== publishers.length) throw new Error('duplicate publishers in plan')
  const subscriptions = room?.subscriptions
  if (!Array.isArray(subscriptions) || subscriptions.length !== topology.subscriptions) throw new Error(`plan must contain exactly ${topology.subscriptions} subscriptions`)
  const edges: [string, string][] = []
  const viewers = new Set<string>()
  for (const edge of subscriptions) {
    if (!Array.isArray(edge) || edge.length !== 2 || typeof edge[0] !== 'string' || typeof edge[1] !== 'string') throw new Error('malformed subscription edge')
    const [viewer, source] = edge as [string, string]
    if (!members.includes(viewer)) throw new Error('unknown viewer actor in plan')
    if (!publishers.includes(source)) throw new Error('unknown publisher source in plan')
    if (viewer === source) throw new Error('self edge in plan')
    if (viewers.has(viewer)) throw new Error('multiple edges per viewer in plan')
    viewers.add(viewer)
    edges.push([viewer, source])
  }
  if (viewers.size !== members.length) throw new Error('plan must give every member exactly one subscription')
  if (topology.ring) {
    for (const [viewer, source] of edges) {
      if (source !== members[(members.indexOf(viewer) + 1) % members.length]) throw new Error('ring plan must subscribe each member to the next listed member')
    }
  }
  const phasesSeconds = plan.phases_seconds
  if (!phasesSeconds || typeof phasesSeconds !== 'object' || Array.isArray(phasesSeconds)) throw new Error('plan must declare phases_seconds')
  return { members, publishers, edges, phasesSeconds, repeats: plan.repeats }
}

export async function actorToken(room: string, identity: string, canPublish: boolean) {
  // Every actor subscribes to exactly one prescribed publisher; grants stay at minimum.
  const value = new AccessToken('devkey', 'secret', { identity, ttl: '2m' })
  value.addGrant({ roomJoin: true, room, canPublish, canPublishData: false, canSubscribe: true })
  return value.toJwt()
}