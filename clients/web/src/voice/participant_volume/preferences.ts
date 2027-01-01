import { defaults, levels, decodeDocument, mergeVolumeChanges, browserStorage, type StoredVolumes, type PreferenceStorage } from './document'
export class VoiceVolumePreferences {
  private accountId: string | null = null
  private current = new Map<string, StoredVolumes>()
  private legacy = true
  private resetRevision = 0
  private readonly changes = new Map<string, Partial<StoredVolumes>>()
  private resetAll = false
  private storageChanged = (event: StorageEvent) => {
    if (!event.key || event.key !== this.key() || !this.storage) return
    try { this.acceptReset(decodeDocument(this.storage.getItem(event.key))) }
    catch { this.report('fallback') }
  }
  private timer: ReturnType<typeof setTimeout> | undefined
  private listeners = new Set<(externalReset: boolean) => void>()
  private _status: 'success' | 'fallback' = 'success'
  private pagehide = () => this.flush()
  constructor(private readonly storage: PreferenceStorage | null = browserStorage()) {
    if (!storage) this._status = 'fallback'
    if (typeof window !== 'undefined') {
      window.addEventListener('pagehide', this.pagehide)
      window.addEventListener('storage', this.storageChanged)
    }
  }
  get status(): 'success' | 'fallback' { return this._status }
  onStatus(listener: (externalReset: boolean) => void): () => void { this.listeners.add(listener); return () => this.listeners.delete(listener) }
  private report(status: 'success' | 'fallback', externalReset = false): void {
    this._status = status
    this.listeners.forEach((listener) => listener(externalReset))
  }
  bind(accountId: string): void {
    this.flush()
    this.accountId = accountId; this.current.clear(); this.legacy = true; this.resetRevision = 0
    this.report(this.storage ? 'success' : 'fallback')
    try {
      const document = decodeDocument(this.storage?.getItem(this.key()!) ?? null)
      this.resetRevision = document.resetRevision
      this.current = new Map(Object.entries(document.volumes)); this.legacy = document.legacy
    } catch { this.legacy = false; this.report('fallback') }
  }
  unbind(): void { this.flush(); this.accountId = null; this.current.clear(); this.legacy = true }
  dispose(): void {
    this.unbind(); this.listeners.clear()
    if (typeof window !== 'undefined') {
      window.removeEventListener('pagehide', this.pagehide)
      window.removeEventListener('storage', this.storageChanged)
    }
  }
  participant(id: string): number { return this.read(id).participant }
  screen(id: string): number { return this.read(id).screen }
  setParticipant(id: string, percent: number): void {
    const saved = this.read(id)
    const participant = levels({ participant: percent }).participant
    this.write(id, { participant, lastNonZero: participant > 0 ? participant : saved.lastNonZero })
  }
  setScreen(id: string, percent: number): void { this.write(id, { screen: levels({ screen: percent }).screen }) }
  restoreParticipant(id: string): void { const saved = this.read(id); this.write(id, { participant: saved.lastNonZero, lastNonZero: saved.lastNonZero }) }
  resetParticipant(id: string): void { this.write(id, { participant: 100, lastNonZero: 100 }) }
  reset(): void {
    this.current.clear()
    this.changes.clear()
    this.legacy = false
    this.resetAll = true
    this.flush()
  }
  private key(): string | null { return this.accountId ? `voice-volume:v2:${this.accountId}` : null }
  private read(id: string): StoredVolumes {
    const cached = this.current.get(id)
    if (cached) return cached
    let saved = defaults()
    if (this.legacy && this.accountId && this.storage) {
      try { saved = levels(JSON.parse(this.storage.getItem(`voice-volume:v1:${this.accountId}:${id}`) ?? '{}')) }
      catch { this.report('fallback') }
    }
    this.current.set(id, saved)
    return saved
  }
  private write(id: string, patch: Partial<StoredVolumes>): void {
    this.current.set(id, { ...this.read(id), ...patch })
    if (!this.key() || !this.storage) { this.report('fallback'); return }
    this.changes.set(id, { ...this.changes.get(id), ...patch })
    clearTimeout(this.timer)
    this.timer = setTimeout(() => this.flush(), 250)
  }

  private acceptReset(document: ReturnType<typeof decodeDocument>): boolean {
    if (document.resetRevision === this.resetRevision) return false
    clearTimeout(this.timer)
    this.changes.clear()
    this.current = new Map(Object.entries(document.volumes))
    this.resetRevision = document.resetRevision
    this.legacy = document.legacy
    this.report('success', true)
    return true
  }

  flush(): void {
    clearTimeout(this.timer); this.timer = undefined
    const key = this.key()
    if (!this.resetAll && !this.changes.size) return
    try {
      if (!key || !this.storage) { this.report('fallback'); return }
      const document = decodeDocument(this.storage.getItem(key))
      if (this.resetAll) {
        document.resetRevision++
        document.legacy = false
        document.volumes = {}
      } else {
        if (this.acceptReset(document)) return
        mergeVolumeChanges(document, this.changes, id => this.read(id))
      }
      this.storage.setItem(key, JSON.stringify(document))
      this.resetRevision = document.resetRevision
      this.report('success')
    } catch { this.report('fallback') }
    finally { this.changes.clear(); this.resetAll = false }
  }
}
