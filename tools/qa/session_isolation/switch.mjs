import {authenticate,document,displayed,expect,login,origin,request,security,assert} from './request.mjs'

export async function restoreOrdering(browser,input,cases) {
  const {context,page}=await document(browser,input)
  const other=await context.newPage()
  let release
  try {
    await other.goto(origin)
    await expect(other.locator('.authentication-page')).toBeVisible()
    await authenticate(page,'qa_admin',input.password)
    let arrived
    const ready=new Promise(resolve=>{arrived=resolve}),hold=new Promise(resolve=>{release=resolve})
    let gated=false
    await page.route('**/api/v1/auth/session',async route=>{
      if(gated)return route.fallback()
      gated=true
      const response=await route.fetch({maxRedirects:0,maxRetries:0})
      assert.equal(response.status(),200)
      arrived();await hold;await route.fulfill({response})
    })
    const navigation=page.goto(origin)
    await ready
    await other.getByLabel('Логин',{exact:true}).fill('qa_switch_peer')
    await other.getByLabel('Пароль',{exact:true}).fill(input.password)
    let loginSent=false
    other.on('request',value=>{if(new URL(value.url()).pathname==='/api/v1/auth/login')loginSent=true})
    await other.getByRole('button',{name:'Войти',exact:true}).click()
    await expect.poll(()=>other.evaluate(async()=>{
      const locks=await navigator.locks.query()
      return locks.pending.some(row=>row.name==='boohtacord:session-cookie:v1')
    })).toBe(true)
    assert.equal(loginSent,false,'Login bypassed an older cookie-writing response')
    release();await navigation
    await displayed(other,'qa_switch_peer')
    await displayed(page,'qa_switch_peer')
    cases.restore_login_serialized=true
    cases.cross_tab_account_refresh=true
  }finally{release?.();await context.close()}
}

export async function delayedProfile(browser,input,cases) {
  const {context,page}=await document(browser,input),other=await context.newPage()
  let release
  try {
    await other.goto(origin)
    await expect(other.locator('.authentication-page')).toBeVisible()
    await authenticate(page,'qa_admin',input.password)
    let arrived,settled,gated=false
    const ready=new Promise(resolve=>{arrived=resolve}),hold=new Promise(resolve=>{release=resolve}),done=new Promise(resolve=>{settled=resolve})
    await page.route('**/api/v1/me',async route=>{
      if(gated)return route.fallback()
      gated=true
      const response=await route.fetch({maxRedirects:0,maxRetries:0})
      assert.equal(response.status(),200)
      arrived();await hold;await route.fulfill({response});settled()
    })
    await page.goto(origin)
    await ready
    await other.getByLabel('Логин',{exact:true}).fill('qa_switch_peer')
    await other.getByLabel('Пароль',{exact:true}).fill(input.password)
    await other.getByRole('button',{name:'Войти',exact:true}).click()
    await displayed(other,'qa_switch_peer')
    await displayed(page,'qa_switch_peer')
    release();await done
    await displayed(page,'qa_switch_peer')
    await expect(page.locator('.user-footer .username small')).toHaveText('Участник')
    await page.screenshot({path:input.directory+'/account-switched.png'})
    cases.old_profile_reply_cannot_enter_new_account=true
  }finally{release?.();await context.close()}
}

export async function inpageSwitch(browser,input,cases) {
  const {context,page}=await document(browser,input)
  try {
    console.log('stage=session-isolation-inpage-initial-login')
    await login(page,'qa_admin',input.password)
    await security(page)
    await page.getByRole('button',{name:'Выйти из аккаунта',exact:true}).click()
    await page.getByRole('dialog',{name:'Подтвердите выход из аккаунта'}).getByRole('button',{name:'Выйти',exact:true}).click()
    await expect(page.locator('.authentication-page')).toBeVisible()
    console.log('stage=session-isolation-inpage-logout-complete')
    await page.getByLabel('Логин',{exact:true}).fill('qa_switch_peer')
    await page.getByLabel('Пароль',{exact:true}).fill(input.password)
    await page.getByRole('button',{name:'Войти',exact:true}).click()
    await displayed(page,'qa_switch_peer')
    await expect(page.locator('.user-footer .username small')).toHaveText('Участник')
    await page.screenshot({path:input.directory+'/inpage-switched.png'})
    cases.inpage_account_switch_clears_private_ui=true
  }catch(error){await page.screenshot({path:input.directory+'/inpage-switch-failure.png'});throw error}
  finally{await context.close()}
}
