import { normalizeAudioVolume } from '../audio_gain'
export interface StoredVolumes { participant: number; lastNonZero: number; screen: number }
export interface VolumeDocument { version: 2; legacy: boolean; resetRevision: number; volumes: Record<string, StoredVolumes> }
export const defaults = (): StoredVolumes => ({ participant: 100, lastNonZero: 100, screen: 100 })
export function levels(value: unknown): StoredVolumes {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return defaults()
  const saved = value as Partial<StoredVolumes>
  const participant = normalizeAudioVolume(saved.participant ?? 100)
  const remembered = typeof saved.lastNonZero === 'number' && saved.lastNonZero > 0 ? normalizeAudioVolume(saved.lastNonZero) : participant
  return { participant, lastNonZero: remembered > 0 ? remembered : 100, screen: normalizeAudioVolume(saved.screen ?? 100) }
}
export function decodeDocument(raw: string | null): VolumeDocument {
  if (raw === null) return { version: 2, legacy: true, resetRevision: 0, volumes: {} }
  const value = JSON.parse(raw) as Partial<VolumeDocument> | null
  if (!value || value.version !== 2 || typeof value.legacy !== 'boolean' || !value.volumes || typeof value.volumes !== 'object' || Array.isArray(value.volumes)) throw new Error('Invalid volume document')
  const resetRevision = value.resetRevision ?? 0
  if (!Number.isSafeInteger(resetRevision) || resetRevision < 0) throw new Error('Invalid volume reset')
  return { version: 2, legacy: value.legacy, resetRevision, volumes: Object.fromEntries(Object.entries(value.volumes).map(([id, value]) => [id, levels(value)])) }
}
export interface PreferenceStorage { getItem(key: string): string | null; setItem(key: string, value: string): void }
export function browserStorage(): PreferenceStorage | null {
  try { return typeof localStorage === 'undefined' ? null : localStorage } catch { return null }
}

// The last flush wins only its edited fields. Voice and its restore level
// form one setting, independent of screen volume and other participants.
export function mergeVolumeChanges(document: VolumeDocument, changes: Map<string, Partial<StoredVolumes>>,
  read: (id: string) => StoredVolumes): void {
  const volumes = new Map(Object.entries(document.volumes))
  for (const [id, patch] of changes) {
    volumes.set(id, { ...(volumes.get(id) ?? read(id)), ...patch })
  }
  document.volumes = Object.fromEntries(volumes)
}
