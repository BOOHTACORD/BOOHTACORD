import {authenticate,closed,document,request,replayDenied,socket,assert} from './request.mjs'

export async function logoutMatrix(browser,input,cases) {
  const a=await document(browser,input),sibling=await document(browser,input),b=await document(browser,input)
  try {
    const owner=await authenticate(a.page,'qa_admin',input.password)
    await authenticate(sibling.page,'qa_admin',input.password)
    const other=await authenticate(b.page,'qa_switch_peer',input.password)
    const cookies=await a.context.cookies()
    assert.ok(cookies.some(value=>value.name==='vp_session'&&value.httpOnly&&value.secure&&value.sameSite==='Lax'&&value.path==='/'))
    for(const path of ['/api/v1/me','/api/v1/auth/session']) {
      const response=await a.context.request.get('https://localhost:4810'+path)
      assert.equal(response.status(),200)
      assert.equal(response.headers()['cache-control'],'no-store')
    }
    await socket(a.page)
    for (const headers of [{Origin:'https://invalid.example'},{}]) {
      const denied=await a.context.request.post('https://localhost:4810/api/v1/auth/logout',{headers})
      assert.equal(denied.status(),403)
    }
    assert.equal((await request(a.page,'/auth/session')).body.account_id,owner)
    const response=await request(a.page,'/auth/logout','POST',undefined,{'X-Account-ID':owner})
    assert.equal(response.status,204)
    await replayDenied(browser,input,cookies)
    const deniedMedia=await a.context.request.get('https://localhost:4810/api/v1/voice/leases/11111111-1111-4111-8111-111111111111/screen-viewers')
    assert.equal(deniedMedia.status(),401)
    assert.equal(deniedMedia.headers()['cache-control'],'private, no-store, max-age=0')
    assert.equal(deniedMedia.headers()['vary'],'Cookie')
    assert.equal(deniedMedia.headers()['x-content-type-options'],'nosniff')
    await closed(a.page)
    assert.equal((await request(sibling.page,'/auth/session')).body.account_id,owner)
    assert.equal((await request(b.page,'/auth/session')).body.account_id,other)
    assert.equal((await request(a.page,'/auth/logout','POST',undefined,{'X-Account-ID':owner})).status,204)
    Object.assign(cases,{secure_cookie:true,logout_http_denied:true,logout_ws_denied:true,
      logout_socket_closed:true,logout_siblings_preserved:true,guarded_logout_idempotent:true,
      origin_guard_preserved:true,private_responses_not_cacheable:true,private_media_cache_policy_preserved:true})
  } finally {await Promise.all([a.context.close(),sibling.context.close(),b.context.close()])}
}

export async function staleLogoutAndReply(browser,input,cases) {
  const {context,page}=await document(browser,input)
  try {
    const owner=await authenticate(page,'qa_admin',input.password)
    let arrived,release
    const ready=new Promise(resolve=>{arrived=resolve}),hold=new Promise(resolve=>{release=resolve})
    let responseCookie=false
    await page.route('**/api/v1/me',async route=>{
      const response=await route.fetch({maxRedirects:0,maxRetries:0})
      assert.equal(response.status(),200)
      responseCookie=Boolean(response.headers()['set-cookie'])
      arrived();await hold;await route.fulfill({response})
    })
    const old=request(page,'/me')
    await ready
    const other=await authenticate(page,'qa_switch_peer',input.password)
    try {
      const denied=await request(page,'/auth/logout','POST',undefined,{'X-Account-ID':owner})
      assert.equal(denied.status,409)
      assert.equal(denied.body.error.code,'SESSION_ACCOUNT_CHANGED')
      assert.equal((await request(page,'/auth/session')).body.account_id,other)
    } finally {release();await old}
    assert.equal(responseCookie,false,'Ordinary protected response rewrote a cookie')
    assert.equal((await request(page,'/auth/session')).body.account_id,other)
    Object.assign(cases,{stale_account_logout_denied:true,late_protected_reply_preserves_account:true})
  } finally {await context.close()}
}
