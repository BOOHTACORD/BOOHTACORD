import { nextTick, ref, type Ref } from 'vue'
import type { TopologyChannel } from './topology_client'

// The command-menu handle exposed by ChannelContextMenu (#948).
export interface ChannelMenuHandle {
  open: (event: MouseEvent, channel: TopologyChannel, favorite: boolean, trigger: HTMLElement | null) => void
  openAt: (trigger: HTMLElement | null, anchorRect: DOMRect | null, channel: TopologyChannel, favorite: boolean) => void
}

interface FavoriteDisclosure {
  isFavorite: (channelId: string) => boolean
  toggleFavorite: (channelId: string) => void
}

// Channel-row action dispatch (#948): the right-click/ellipsis/Shift+F10 command menu
// and the favorite toggle with navigation scroll compensation. Opening the menu never
// selects another channel and never sends a mutation.
export function useChannelRowActions(disclosure: FavoriteDisclosure): {
  channelContextMenu: Ref<ChannelMenuHandle | null>
  openChannelMenu: (event: MouseEvent, channel: TopologyChannel) => void
  openChannelMenuFromButton: (event: MouseEvent, channel: TopologyChannel) => void
  channelRowKeydown: (event: KeyboardEvent, channel: TopologyChannel) => void
  toggleFavorite: (channelId: string, event: MouseEvent) => Promise<void>
} {
  const channelContextMenu = ref<ChannelMenuHandle | null>(null)
  function openChannelMenu(event: MouseEvent, channel: TopologyChannel): void {
    const row = event.currentTarget instanceof HTMLElement ? event.currentTarget : null
    const target = event.target instanceof Element ? event.target.closest<HTMLElement>('button') : null
    channelContextMenu.value?.open(event, channel, disclosure.isFavorite(channel.id), target ?? row?.querySelector<HTMLElement>('.channel-button') ?? null)
  }
  function openChannelMenuFromButton(event: MouseEvent, channel: TopologyChannel): void {
    const trigger = event.currentTarget instanceof HTMLElement ? event.currentTarget : null
    channelContextMenu.value?.openAt(trigger, trigger?.getBoundingClientRect() ?? null, channel, disclosure.isFavorite(channel.id))
  }
  function channelRowKeydown(event: KeyboardEvent, channel: TopologyChannel): void {
    if (event.key !== 'ContextMenu' && !(event.key === 'F10' && event.shiftKey)) return
    event.preventDefault()
    const trigger = event.target instanceof Element ? event.target.closest<HTMLElement>('button') : null
    const anchor = trigger?.getBoundingClientRect() ?? (event.currentTarget instanceof HTMLElement ? event.currentTarget.getBoundingClientRect() : null)
    channelContextMenu.value?.openAt(trigger, anchor, channel, disclosure.isFavorite(channel.id))
  }
  async function toggleFavorite(channelId: string, event: MouseEvent): Promise<void> {
    const button = event.currentTarget
    if (!(button instanceof HTMLElement)) {
      disclosure.toggleFavorite(channelId)
      return
    }
    const row = button.closest<HTMLElement>('.channel-row')
    const scrollContainer = row?.closest<HTMLElement>('.nav-content')
    const rowTop = row?.getBoundingClientRect().top
    disclosure.toggleFavorite(channelId)
    await nextTick()
    if (row && scrollContainer && rowTop !== undefined) {
      scrollContainer.scrollTop += row.getBoundingClientRect().top - rowTop
    }
  }
  return { channelContextMenu, openChannelMenu, openChannelMenuFromButton, channelRowKeydown, toggleFavorite }
}