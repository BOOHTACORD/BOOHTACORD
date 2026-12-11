// Exact L03 plan loading for the fanout pilot: one room, twenty unique members, four publishers
// drawn from the membership, and forty distinct prescribed edges of two different non-self sources
// per viewer. Anything else fails here, before the pilot opens a browser context or connects.
import { readFileSync } from 'node:fs'
import type { Plan } from './screen_matrix_l01_plan'

const L03_ACTORS = 20
const L03_PUBLISHERS = 4
const L03_EDGES = 40
const L03_SOURCES_PER_VIEWER = 2

export function readL03Plan(path: string): Plan {
  let plan: any
  try {
    plan = JSON.parse(readFileSync(path, 'utf8'))
  } catch {
    throw new Error('SCREEN_MATRIX_PLAN must be the UTF-8 JSON plan from planner.py --profile L03')
  }
  if (plan?.profile?.id !== 'L03') throw new Error('plan must be compiled from profile L03')
  const rooms = plan.rooms
  if (!Array.isArray(rooms) || rooms.length !== 1) throw new Error('plan must describe exactly one room')
  const room = rooms[0]
  const members = room?.members
  if (!Array.isArray(members) || members.length !== L03_ACTORS || members.some((m: unknown) => typeof m !== 'string')) throw new Error(`plan must contain exactly ${L03_ACTORS} string actors`)
  if (new Set(members).size !== members.length) throw new Error('duplicate actors in plan')
  const publishers = room?.publishers
  if (!Array.isArray(publishers) || publishers.length !== L03_PUBLISHERS || publishers.some((p: string) => !members.includes(p))) throw new Error(`plan must contain exactly ${L03_PUBLISHERS} publishers drawn from the membership`)
  if (new Set(publishers).size !== publishers.length) throw new Error('duplicate publishers in plan')
  const subscriptions = room?.subscriptions
  if (!Array.isArray(subscriptions) || subscriptions.length !== L03_EDGES) throw new Error(`plan must contain exactly ${L03_EDGES} subscriptions`)
  const edges: [string, string][] = []
  const perViewer = new Map<string, Set<string>>()
  for (const edge of subscriptions) {
    if (!Array.isArray(edge) || edge.length !== 2 || typeof edge[0] !== 'string' || typeof edge[1] !== 'string') throw new Error('malformed subscription edge')
    const [viewer, source] = edge as [string, string]
    if (!members.includes(viewer)) throw new Error('unknown viewer actor in plan')
    if (!publishers.includes(source)) throw new Error('unknown publisher source in plan')
    if (viewer === source) throw new Error('self edge in plan')
    const sources = perViewer.get(viewer) ?? new Set<string>()
    if (sources.has(source)) throw new Error('duplicate source per viewer in plan')
    sources.add(source)
    perViewer.set(viewer, sources)
    edges.push([viewer, source])
  }
  for (const [viewer, sources] of perViewer) {
    if (sources.size !== L03_SOURCES_PER_VIEWER) throw new Error(`viewer ${viewer} must subscribe to exactly ${L03_SOURCES_PER_VIEWER} distinct sources`)
  }
  if (perViewer.size !== members.length) throw new Error('every L03 member must be a viewer with prescribed sources')
  const phasesSeconds = plan.phases_seconds
  if (!phasesSeconds || typeof phasesSeconds !== 'object' || Array.isArray(phasesSeconds)) throw new Error('plan must declare phases_seconds')
  return { members, publishers, edges, phasesSeconds, repeats: plan.repeats }
}