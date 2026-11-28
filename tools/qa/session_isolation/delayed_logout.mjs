import {authenticate,document,expect,login,request,security,assert} from './request.mjs'

export async function delayedLogout(browser,input,cases) {
  const {context,page}=await document(browser,input)
  let release
  try {
    await login(page,'qa_admin',input.password)
    await security(page)
    let arrived,gated=false,cookie=false
    const ready=new Promise(resolve=>{arrived=resolve}),hold=new Promise(resolve=>{release=resolve})
    await page.route('**/api/v1/auth/logout',async route=>{
      assert.equal(route.request().headers()['x-account-id']?.length>0,true,'UI logout lacked its displayed account')
      assert.equal(gated,false);gated=true
      const response=await route.fetch({maxRedirects:0,maxRetries:0})
      assert.equal(response.status(),204)
      cookie=Boolean(response.headers()['set-cookie'])
      arrived();await hold;await route.fulfill({response})
    })
    await page.getByRole('button',{name:'Выйти из аккаунта',exact:true}).click()
    await page.getByRole('dialog',{name:'Подтвердите выход из аккаунта'}).getByRole('button',{name:'Выйти',exact:true}).click()
    await ready
    const other=await context.newPage()
    await other.goto('https://localhost:4810/api/v1/health')
    // A legitimate newer HTTP login is already complete when the older reply
    // arrives. Keep that reply unchanged; only its delivery is controlled.
    const account=await authenticate(other,'qa_switch_peer',input.password)
    release()
    await expect(page.locator('.authentication-page')).toBeVisible()
    assert.equal(cookie,false,'Guarded logout cleared a newer login cookie')
    assert.equal((await request(other,'/auth/session')).body.account_id,account)
    cases.delayed_guarded_logout_preserves_new_login=true
  }finally{release?.();await context.close()}
}
