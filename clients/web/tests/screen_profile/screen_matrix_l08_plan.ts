// L08 planner validation and explicit membership for the catalog join-leave-switch-a-b-a
// scenario: 20 actors, 10 ScreenShare publishers, one assigned source A per member (the plan
// edge, publishers included) and one deterministic alternate B per viewer. Validation stays
// exact and refuses any plan drift before a socket is opened.
import { readFileSync } from 'node:fs'

export const L08_ACTORS = 20
export const L08_PUBLISHERS = 10
export const L08_SWITCHES_PER_VIEWER = 100
export const L08_ROUND_TRIPS = L08_SWITCHES_PER_VIEWER / 2

export type L08Phases = { warmup: number; ramp: number; steady: number; cooldown: number }
export type L08Member = { index: number; identity: string; publishes: boolean; selected: string; alternate: string }
export type L08Membership = {
  members: L08Member[]; publishers: string[]; viewerOnly: number[]
  switchesPerViewer: number; roundTrips: number; phases: L08Phases
}

// B is the next published room source after A in plan order, wrapping, skipping A and the
// viewer's own identity: deterministic, distinct from both, and balanced because the catalog's
// balanced assignment gives every source exactly the same audience.
export function alternateFor(publishers: string[], selected: string, viewer: string): string {
  const start = publishers.indexOf(selected)
  if (start < 0) throw new Error('assigned source is not a published room source')
  for (let step = 1; step <= publishers.length; step++) {
    const candidate = publishers[(start + step) % publishers.length]
    if (candidate !== selected && candidate !== viewer) return candidate
  }
  throw new Error('no distinct alternate source for viewer')
}

export function readL08Membership(planPath: string): L08Membership {
  let plan: any
  try {
    plan = JSON.parse(readFileSync(planPath, 'utf8'))
  } catch {
    throw new Error('SCREEN_MATRIX_PLAN must be the UTF-8 JSON plan from planner.py --profile L08')
  }
  if (plan?.profile?.id !== 'L08') throw new Error('plan must be compiled from profile L08')
  if (plan.profile.switches_per_viewer !== L08_SWITCHES_PER_VIEWER) throw new Error(`plan must declare switches_per_viewer ${L08_SWITCHES_PER_VIEWER}`)
  const rooms = plan.rooms
  if (!Array.isArray(rooms) || rooms.length !== 1) throw new Error('plan must describe exactly one room')
  const room = rooms[0]
  const members = room?.members
  if (!Array.isArray(members) || members.length !== L08_ACTORS || members.some((member: unknown) => typeof member !== 'string')) throw new Error(`plan must contain exactly ${L08_ACTORS} string actors`)
  if (new Set(members).size !== members.length) throw new Error('duplicate actors in plan')
  const publishers = room?.publishers
  if (!Array.isArray(publishers) || publishers.length !== L08_PUBLISHERS || publishers.some((publisher: string) => !members.includes(publisher))) throw new Error(`plan must contain exactly ${L08_PUBLISHERS} publishers drawn from the membership`)
  if (new Set(publishers).size !== publishers.length) throw new Error('duplicate publishers in plan')
  const subscriptions = room?.subscriptions
  if (!Array.isArray(subscriptions) || subscriptions.length !== L08_ACTORS) throw new Error(`plan must contain exactly ${L08_ACTORS} single-receiver subscriptions`)
  const selected = new Map<string, string>()
  for (const edge of subscriptions) {
    if (!Array.isArray(edge) || edge.length !== 2 || typeof edge[0] !== 'string' || typeof edge[1] !== 'string') throw new Error('malformed subscription edge')
    const [viewer, source] = edge as [string, string]
    if (!members.includes(viewer)) throw new Error('unknown viewer actor in plan')
    if (!publishers.includes(source)) throw new Error('unknown publisher source in plan')
    if (viewer === source) throw new Error('self edge in plan')
    if (selected.has(viewer)) throw new Error('multiple edges per viewer in plan')
    selected.set(viewer, source)
  }
  if (selected.size !== members.length) throw new Error('plan must give every member exactly one assigned source')
  const audiences = publishers.map(source => subscriptions.filter(([, edgeSource]) => edgeSource === source).length)
  if (new Set(audiences).size !== 1) throw new Error('balanced plan must assign every source the same audience')
  const viewerOnly = members.map((member, index) => (publishers.includes(member) ? -1 : index)).filter(index => index >= 0)
  if (viewerOnly.length !== L08_ACTORS - L08_PUBLISHERS) throw new Error(`plan must contain exactly ${L08_ACTORS - L08_PUBLISHERS} viewer-only actors`)
  const phaseSeconds = plan.phases_seconds
  if (!phaseSeconds || typeof phaseSeconds !== 'object' || Array.isArray(phaseSeconds)) throw new Error('plan must declare phases_seconds')
  const positive = (key: keyof L08Phases) => {
    const value = (phaseSeconds as Record<string, unknown>)[key]
    if (typeof value !== 'number' || !Number.isFinite(value) || value <= 0) throw new Error(`plan phases_seconds.${key} must be a positive finite number`)
    return value
  }
  const list: L08Member[] = members.map((identity, index) => {
    const picks = selected.get(identity)!
    return { index, identity, publishes: publishers.includes(identity), selected: picks, alternate: alternateFor(publishers, picks, identity) }
  })
  return { members: list, publishers, viewerOnly, switchesPerViewer: L08_SWITCHES_PER_VIEWER, roundTrips: L08_ROUND_TRIPS, phases: { warmup: positive('warmup'), ramp: positive('ramp'), steady: positive('steady'), cooldown: positive('cooldown') } }
}