import { useRealtimeStore, type RealtimeSocket } from '../../src/realtime/realtime_store'

export async function recoverRealtime(): Promise<void> {
  const sockets: RealtimeSocket[] = []
  const store = useRealtimeStore()
  store.connect(() => {}, () => {
    const socket: RealtimeSocket = { close: () => {}, onclose: null, onerror: null, onmessage: null, onopen: null }
    sockets.push(socket)
    return socket
  }, 'ws://synthetic.invalid', { checkSession: async () => true, random: () => 0 })
  const ready = (socket: RealtimeSocket) => socket.onmessage?.({ data: JSON.stringify({
    event_id: 'ready', kind: 'connection.ready', occurred_at: new Date().toISOString(), payload: {},
  }) } as MessageEvent)
  try {
    ready(sockets[0])
    sockets[0].onerror?.({} as Event)
    const deadline = performance.now() + 5000
    while (sockets.length < 2 && performance.now() < deadline) {
      await new Promise(resolve => setTimeout(resolve, 20))
    }
    if (sockets.length < 2) throw new Error('Synthetic recovery did not retry')
    ready(sockets[1])
  } finally { store.disconnect() }
}
