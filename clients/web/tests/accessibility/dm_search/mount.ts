import type { Page } from '@playwright/test'

export async function mountDMSearch(page: Page) {
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto('/')
  await page.evaluate(async () => {
    // Replacing DOM does not stop the real app or its pending requests.
    (document.querySelector('#app') as Element & { __vue_app__?: { unmount(): void } })?.__vue_app__?.unmount()
    const load = (path: string) => import(path)
    const [{ createApp, h, ref }, { createPinia }, { useDirectMessageStore }, { useSearchTargetStore }, { default: Component }] = await Promise.all([
      load('/node_modules/.vite/deps/vue.js'),
      load('/node_modules/.vite/deps/pinia.js'),
      load('/src/direct_message/direct_message_store.ts'),
      load('/src/search/search_target_store.ts'),
      load('/src/direct_message/DirectMessageConversation.vue'),
    ]) as any
    const pinia = createPinia()
    const store = useDirectMessageStore(pinia)
    const searchTarget = useSearchTargetStore(pinia)
    const conversationId = ref('dm-1')
    await store.open(conversationId.value)
    document.body.innerHTML = '<div id="mount"></div>'
    createApp({ render: () => h('main', { style: 'display:flex;flex-direction:column;height:100vh;min-height:0' }, [
      h('button', {
        type: 'button',
        onClick: () => {
          conversationId.value = conversationId.value === 'dm-1' ? 'dm-2' : 'dm-1'
          void store.open(conversationId.value)
        },
      }, 'Переключить диалог'),
      h('button', { type: 'button', onClick: () => searchTarget.open({ kind: 'DIRECT_MESSAGE', conversationId: 'dm-1', messageId: 'message-1' }) }, 'Открыть результат из основного поиска'),
      h(Component, {
        style: 'flex:1 1 0;min-height:0',
        accountId: 'self', active: true, directMessageId: conversationId.value,
        otherParticipantId: 'member-1',
        otherParticipantDisplayName: conversationId.value === 'dm-1' ? 'Алиса' : 'Борис',
        navOpen: false,
      }),
    ]) }).use(pinia).mount('#mount')
  })

}
