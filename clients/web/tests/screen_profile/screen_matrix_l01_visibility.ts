import type { Room } from 'livekit-client'

export type RoomVisibility = {
  participants: number; expectedRemote: number; visibleRemote: number
  unexpectedRemote: number; missingRemote: number; matched: boolean
}

// Exact room-membership read for the two-room L06/L07 pilots: compares the actually visible remote
// identities against the plan's room mates inside the browser and returns counts only, so no
// identity list crosses the Node boundary.
export function compareRoomVisibility(room: Room | null, expected: string[]): RoomVisibility {
  const visible = room ? Array.from(room.remoteParticipants.keys()) : []
  const expectedSet = new Set(expected)
  const unexpectedRemote = visible.filter(identity => !expectedSet.has(identity)).length
  const missingRemote = expected.filter(identity => !room?.remoteParticipants.has(identity)).length
  const visibleRemote = visible.length
  return {
    participants: room?.numParticipants ?? 0, expectedRemote: expected.length, visibleRemote,
    unexpectedRemote, missingRemote,
    matched: room !== null && unexpectedRemote === 0 && missingRemote === 0 && visibleRemote === expected.length,
  }
}
