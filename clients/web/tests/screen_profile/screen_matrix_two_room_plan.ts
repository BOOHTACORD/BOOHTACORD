// Exact two-room plan loading for the L06/L07 pilots: the adapter keeps per-member room membership
// from the compiled plan rooms instead of inferring it from member names, requires exactly two
// 15-member rooms with 5 (L06) or 10 (L07) publishers each, one exact assigned non-self local
// source for every member, no cross-room edges, and exposes room assignment hints so tokens stay
// scoped to the actor's own fresh room.
import { readFileSync } from 'node:fs'
import type { Plan, ProfileId } from './screen_matrix_l01_plan'

export type TwoRoomProfileId = Extract<ProfileId, 'L06' | 'L07'>
export type TwoRoom = { index: number; members: string[]; publishers: string[]; edges: [string, string][] }
export type TwoRoomPlan = Plan & {
  profile: TwoRoomProfileId; scenario: string; rooms: TwoRoom[]
  roomOfMember: Map<string, number>; viewerHistogram: number[][]; unassignedSources: number[][]
}

const ROOM_SPEC: Record<TwoRoomProfileId, { rooms: number; members: number; publishers: number }> = {
  L06: { rooms: 2, members: 15, publishers: 5 },
  L07: { rooms: 2, members: 15, publishers: 10 },
}

// Room assignment hints for token creation: one fresh room name per plan room per run, so every
// actor receives a token scoped to its own room and never to a shared room.
export function twoRoomNames(profile: TwoRoomProfileId, runId: string): string[] {
  return Array.from({ length: ROOM_SPEC[profile].rooms }, (_, index) => `screen-matrix-${profile.toLowerCase()}-${runId}-r${index + 1}`)
}

function parseRoom(room: any, index: number, spec: { members: number; publishers: number }): TwoRoom {
  const members = room?.members
  if (!Array.isArray(members) || members.length !== spec.members || members.some((m: unknown) => typeof m !== 'string')) throw new Error(`room ${index + 1} must contain exactly ${spec.members} string actors`)
  if (new Set(members).size !== members.length) throw new Error('duplicate actors in room')
  const publishers = room?.publishers
  if (!Array.isArray(publishers) || publishers.length !== spec.publishers || publishers.some((p: string) => !members.includes(p))) throw new Error(`room ${index + 1} must contain exactly ${spec.publishers} publishers drawn from its membership`)
  if (new Set(publishers).size !== publishers.length) throw new Error('duplicate publishers in room')
  const subscriptions = room?.subscriptions
  if (!Array.isArray(subscriptions) || subscriptions.length !== spec.members) throw new Error(`room ${index + 1} must contain exactly ${spec.members} subscriptions`)
  const edges: [string, string][] = []
  const perViewer = new Map<string, string>()
  for (const edge of subscriptions) {
    if (!Array.isArray(edge) || edge.length !== 2 || typeof edge[0] !== 'string' || typeof edge[1] !== 'string') throw new Error('malformed subscription edge')
    const [viewer, source] = edge as [string, string]
    // Room-scoped membership and publisher lists reject cross-room edges by construction.
    if (!members.includes(viewer)) throw new Error(`room ${index + 1}: viewer outside room membership`)
    if (!publishers.includes(source)) throw new Error(`room ${index + 1}: source is not a local publisher of the same room`)
    if (viewer === source) throw new Error('self edge in plan')
    if (perViewer.has(viewer)) throw new Error('multiple edges per viewer in plan')
    perViewer.set(viewer, source)
    edges.push([viewer, source])
  }
  if (perViewer.size !== spec.members) throw new Error(`every room ${index + 1} member must have exactly one assigned local source`)
  return { index, members, publishers, edges }
}

export function readTwoRoomPlan(path: string, profile: TwoRoomProfileId): TwoRoomPlan {
  let plan: any
  try {
    plan = JSON.parse(readFileSync(path, 'utf8'))
  } catch {
    throw new Error(`SCREEN_MATRIX_PLAN must be the UTF-8 JSON plan from planner.py --profile ${profile}`)
  }
  if (plan?.profile?.id !== profile) throw new Error(`plan must be compiled from profile ${profile}`)
  const spec = ROOM_SPEC[profile]
  const rooms = plan.rooms
  if (!Array.isArray(rooms) || rooms.length !== spec.rooms) throw new Error(`plan must describe exactly ${spec.rooms} rooms`)
  const parsed: TwoRoom[] = rooms.map((room: unknown, index: number) => parseRoom(room, index, spec))
  const allMembers = parsed.flatMap(room => room.members)
  if (new Set(allMembers).size !== allMembers.length) throw new Error('actors must be unique across rooms')
  if (plan.participants !== allMembers.length) throw new Error('plan participant count does not equal room membership')
  if (plan.publishers !== parsed.reduce((sum, room) => sum + room.publishers.length, 0)) throw new Error('plan publisher count does not equal room publishers')
  if (plan.max_subscriptions_per_viewer !== 1) throw new Error('the two-room pilot requires one subscription per viewer')
  const roomOfMember = new Map(allMembers.map((member, index) => [member, Math.floor(index / spec.members)] as [string, number]))
  const edges = parsed.flatMap(room => room.edges)
  const flat = Array.isArray(plan.subscriptions) ? plan.subscriptions : []
  if (flat.length !== edges.length || edges.some(([viewer, source], index) => flat[index]?.[0] !== viewer || flat[index]?.[1] !== source)) throw new Error('plan subscriptions must equal the room edges in compiled order')
  const viewerHistogram = parsed.map(room => room.publishers.map(source => room.edges.filter(([, sourceEdge]) => sourceEdge === source).length))
  const unassignedSources = parsed.map((room, index) => room.publishers.map((_publisher, publisherIndex) => publisherIndex).filter(publisherIndex => viewerHistogram[index][publisherIndex] === 0))
  const phasesSeconds = plan.phases_seconds
  if (!phasesSeconds || typeof phasesSeconds !== 'object' || Array.isArray(phasesSeconds)) throw new Error('plan must declare phases_seconds')
  const scenario = plan.profile?.scenario
  if (typeof scenario !== 'string' || scenario === '') throw new Error('plan must declare a semantic scenario name')
  return { members: allMembers, publishers: parsed.flatMap(room => room.publishers), edges, phasesSeconds, repeats: plan.repeats, profile, scenario, rooms: parsed, roomOfMember, viewerHistogram, unassignedSources }
}