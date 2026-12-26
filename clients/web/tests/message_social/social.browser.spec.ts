import { expect,test,type Page } from '@playwright/test'
const channel='11111111-1111-4111-8111-111111111111',message='22222222-2222-4222-8222-222222222222',author='33333333-3333-4333-8333-333333333333'
async function openPicker(page: Page) {
  const row = page.locator('.message-row')
  await row.hover()
  await row.getByRole('button', { name: 'Добавить реакцию' }).click()
}
async function openMenu(page: Page) {
  await page.locator('.message-row').focus()
  await page.locator('.message-actions-toggle').click()
}

test('hover, keyboard and context menu share one social owner without moving the text', async ({page}) => {
  const state = await fixture(page, true)
  const row = page.locator('.message-row')
  await expect.poll(() => state.reads).toBe(1)
  await expect(row.getByRole('status')).toHaveCount(0)
  const text = row.getByText('Synthetic message')
  const before = await text.boundingBox()
  const toolbar = row.getByRole('group', {name:'Быстрые действия',includeHidden:true})
  await expect(toolbar).toBeHidden()
  await row.hover()
  await expect(toolbar.getByRole('button')).toHaveCount(3)
  expect(await text.boundingBox()).toEqual(before)
  expect(before!.x + before!.width).toBeLessThanOrEqual((await toolbar.boundingBox())!.x)
  await openPicker(page)
  const palette = row.locator('.reaction-palette')
  await page.mouse.move(1,1)
  await expect(palette.getByRole('button').first()).toBeFocused()
  await page.keyboard.press('Escape')
  await expect(toolbar.getByRole('button',{name:'Добавить реакцию'})).toBeFocused()
  await row.press('Shift+F10')
  await expect(row.getByRole('button',{name:'Закрепить сообщение'})).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(row.locator('.message-actions-toggle')).toBeFocused()
  await text.click({button:'right'})
  await expect(row.locator('.message-actions-toggle')).toHaveAttribute('aria-expanded','true')
  expect(state.reads).toBe(1)
  expect(state.commands).toHaveLength(0)
})
test('ten short messages retain 15/22 text, compact grouping and an unobstructed toolbar', async ({page}) => {
  const state = await fixture(page)
  await expect.poll(() => state.reads).toBe(1)
  await page.evaluate(async () => {
    const load = (path: string) => import(path)
    const {createApp, h} = await load('/node_modules/.vite/deps/vue.js')
    const {createPinia} = await load('/node_modules/.vite/deps/pinia.js')
    const {default: MessageItem} = await load('/src/conversation/MessageItem.vue')
    document.body.innerHTML = '<div id="mount"></div>'
    const rows = Array.from({length: 10}, (_, index) => {
      const id = '22222222-2222-4222-8222-22222222222' + index
      return h(MessageItem, {
        message: { id, channelId:'11111111-1111-4111-8111-111111111111', authorId:'33333333-3333-4333-8333-333333333333',
          clientMessageId:id, body:'Message '+index, createdAt:'2026-10-04T12:00:00Z', revision:1, deleted:false },
        grouped:index > 0, canEdit:false, canDelete:false,
        onReply:() => {document.body.dataset.target = id},
      })
    })
    createApp({render:()=>h('div',rows)}).use(createPinia()).mount('#mount')
  })
  const rows = page.locator('.message-row')
  await expect(rows).toHaveCount(10)
  await expect(rows.locator('.message-meta')).toHaveCount(1)
  await expect(rows.locator('.message-avatar-spacer')).toHaveCount(9)
  await expect(rows.locator('[role=status]')).toHaveCount(0)
  await expect(rows.locator('p').first()).toHaveCSS('font-size','15px')
  await expect(rows.locator('p').last()).toHaveCSS('line-height','22px')
  // Each legacy row had a permanent 28px summary in addition to the 22px text.
  const height = await rows.evaluateAll(items => items.reduce((sum, item) => sum + item.getBoundingClientRect().height, 0))
  expect(height).toBeLessThan(10 * (28 + 22))
  const grouped = rows.nth(4)
  const before = await grouped.boundingBox()
  await grouped.focus()
  await expect(grouped.getByRole('button')).toHaveCount(3)
  expect(await grouped.boundingBox()).toEqual(before)
  const bar = (await grouped.locator('.message-actions').boundingBox())!
  expect(bar.y + bar.height).toBeLessThanOrEqual((await rows.nth(5).boundingBox())!.y)
  await grouped.getByRole('button',{name:'Ответить'}).click()
  await expect(page.locator('body')).toHaveAttribute('data-target','22222222-2222-4222-8222-222222222224')
  await page.locator('#mount').evaluate(el => {el.style.width='340px'})
  await expect(grouped.getByRole('button')).toHaveCount(1)
  await grouped.locator('.message-actions-toggle').click()
  await expect(grouped.getByRole('button',{name:'Добавить реакцию'})).toBeVisible()
  expect(state.reads).toBe(2)
})

async function fixture(page:Page,admin=false){
 page.on('pageerror',error=>console.error('Component fixture error:',error.message))
 const commands:{method:string;url:string;body:string|null}[]=[];let present=false,pinned=true,reads=0
 await page.route('**/api/v1/members**',route=>route.fulfill({json:{members:[]}}))
 await page.route('**/message-reactions?**',route=>{reads++;return route.fulfill({json:{reactions:present?[{message_id:message,emoji:'👍',count:1,mine:true}]:[],can_pin:admin&&route.request().url().includes('/channels/')}})})
 await page.route('**/api/v1/**/messages/*/reactions/*',route=>{commands.push({method:route.request().method(),url:route.request().url(),body:route.request().postData()});present=route.request().method()==='PUT';return route.fulfill({status:204})})
 await page.route(`**/api/v1/channels/${channel}/pins`,route=>route.fulfill({json:{can_manage:admin,pins:pinned?[{message_id:message,pinned_at:'2026-10-09T12:01:00Z',author_id:author,preview:'<script>unsafe()</script>',message_created_at:'2026-10-09T12:00:00Z'}]:[]}}))
 await page.route(`**/api/v1/admin/text-channels/${channel}/pins/${message}`,route=>{commands.push({method:route.request().method(),url:route.request().url(),body:route.request().postData()});pinned=route.request().method()==='PUT';return route.fulfill({status:204})})
 await page.goto('/tests/message_social/fixture.html')
 return {commands,get reads(){return reads}}
}
test('real message has six desired-state reactions and recovery refresh; logout releases observers',async({page})=>{
 const state=await fixture(page)
 await openPicker(page)
 const like=page.locator('.reaction-palette').getByRole('button',{name:'Реакция 👍',exact:true})
 await expect(like).toBeEnabled();await expect(page.locator('.reaction-palette').getByRole('button')).toHaveCount(6)
 await like.click();await expect(like).toHaveAttribute('aria-pressed','true');await expect(like).toContainText('1')
 await like.click();await expect(like).toHaveAttribute('aria-pressed','false')
 expect(state.commands.map(c=>c.method)).toEqual(['PUT','DELETE']);expect(state.commands.every(c=>c.body===null)).toBeTruthy()
 const before=state.reads;await page.getByRole('button',{name:'Переподключиться'}).click();await expect.poll(()=>state.reads).toBeGreaterThan(before)
 await page.getByRole('button',{name:'Завершить сессию'}).click();const stopped=state.reads
 await page.getByRole('button',{name:'Переподключиться'}).click();await expect(page.getByRole('group',{name:'Реакции на сообщение'})).toHaveCount(0);expect(state.reads).toBe(stopped)
})
test('DM reaction uses private route and never exposes TEXT pin controls',async({page})=>{
 const state=await fixture(page,true);await page.getByRole('button',{name:'Открыть DM'}).click()
 await openPicker(page)
 const like=page.locator('.reaction-palette').getByRole('button',{name:'Реакция 👍',exact:true});await expect(like).toBeEnabled();await like.click();await expect(like).toHaveAttribute('aria-pressed','true')
 expect(state.commands[0].url).toContain(`/direct-messages/${channel}/messages/${message}/reactions/`)
 await expect(page.getByRole('button',{name:'Закрепить сообщение'})).toHaveCount(0)
 await page.getByRole('button',{name:'Открыть поиск'}).click();await expect(page.getByRole('button',{name:'Закреплённые',exact:true})).toHaveCount(0)
})
test('TEXT admin pin panel escapes preview, removes pin and opens original ID',async({page})=>{
 const state=await fixture(page,true);await openMenu(page);await page.getByRole('button',{name:'Закрепить сообщение'}).click();expect(state.commands[0].method).toBe('PUT')
 await page.getByRole('button',{name:'Открыть поиск'}).click();await page.getByRole('button',{name:'Закреплённые',exact:true}).click()
 await expect(page.getByText('<script>unsafe()</script>',{exact:true})).toBeVisible();await expect(page.locator('.pin-panel script')).toHaveCount(0)
 await page.getByRole('button',{name:'Снять закрепление'}).click();await expect(page.getByText('Закреплений пока нет.')).toBeVisible();expect(state.commands.at(-1)?.method).toBe('DELETE')
 await page.getByRole('button',{name:'Закрыть поиск'}).click();await openMenu(page);await page.getByRole('button',{name:'Закрепить сообщение'}).click()
 await page.getByRole('button',{name:'Открыть поиск'}).click();await page.getByRole('button',{name:'Закреплённые',exact:true}).click()
 await page.getByRole('button',{name:/Открыть закреплённое сообщение/}).click();await expect(page.getByTestId('target')).toHaveText(`CHANNEL:${channel}:${message}`)
})
test('failed metadata clears stale count and provides authoritative retry',async({page})=>{
 await fixture(page);await page.route('**/message-reactions?**',route=>route.fulfill({status:403}))
 await page.getByRole('button',{name:'Переподключиться'}).click();await expect(page.getByRole('alert')).toContainText('403')
 await openPicker(page)
 await expect(page.locator('.reaction-palette').getByRole('button',{name:'Реакция 👍',exact:true})).toBeDisabled();await expect(page.getByRole('button',{name:'Обновить реакции'})).toBeEnabled()
})
