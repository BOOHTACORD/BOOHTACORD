import { chromium, expect, origin, login, security, openNavigation } from '../client_lifecycle/request.mjs'
import assert from 'node:assert/strict'
import { prepareOwnedLoopback } from '../client_lifecycle/loopback_navigation.mjs'
export { chromium, expect, origin, login, security, assert }
export const socketURL = 'wss://localhost:4810/api/v1/realtime?capabilities=role_permissions_v1,maintenance_v1,voice_roster_v2'

export async function request(page, path, method='GET', body, headers={}) {
  const label=path.startsWith('/me/sessions/')?'/me/sessions/:handle':path
  assert.ok(['/auth/login','/auth/register','/auth/session','/auth/logout','/me','/me/sessions','/me/sessions/:handle'].includes(label))
  try {
  const value=await page.evaluate(async input => {
    const response = await fetch('/api/v1'+input.path, { method:input.method, credentials:'same-origin',
      headers:{'content-type':'application/json',...input.headers}, ...(input.body===undefined?{}:{body:JSON.stringify(input.body)}) })
    return {status:response.status,body:await response.json().catch(()=>null)}
  }, {path,method,body,headers})
  console.log('session-isolation-http='+method+':'+label+':'+value.status)
  return value
  }catch(error){console.log('session-isolation-http='+method+':'+label+':network-error');throw error}
}

export async function document(browser, input) {
  const context = await browser.newContext({ignoreHTTPSErrors:true,
    viewport:{width:input.viewport.width,height:input.viewport.height},
    deviceScaleFactor:input.viewport.device_scale_factor,isMobile:input.viewport.is_mobile,hasTouch:input.viewport.has_touch})
  const page = await context.newPage()
  context.on('response', value => {
    if(new URL(value.url()).pathname==='/api/v1/auth/login')console.log('session-isolation-login-status='+value.status())
  })
  context.on('requestfailed', value => {
    const code={'net::ERR_NETWORK_CHANGED':'network_changed','net::ERR_CONNECTION_RESET':'reset',
      'net::ERR_CONNECTION_CLOSED':'closed','net::ERR_ABORTED':'aborted'}[value.failure()?.errorText]??'other'
    console.log('session-isolation-transport='+code)
  })
  page.setDefaultTimeout(15000)
  // The existing barrier retries only initial GET navigation, before any
  // credential is entered. Authentication and mutations are never retried.
  await prepareOwnedLoopback(page,origin)
  await page.goto(origin+'/api/v1/health')
  return {context,page}
}

export async function authenticate(page,name,password) {
  const response=await request(page,'/auth/login','POST',{login:name,password})
  assert.ok(response.status>=200&&response.status<300,'Synthetic login rejected')
  const current=await request(page,'/auth/session')
  assert.equal(current.status,200)
  assert.equal(current.body.authenticated,true)
  return current.body.account_id
}

export async function socket(page) {
  await page.evaluate(url=>{
    const value={ready:false,closed:false,kinds:[],socket:new WebSocket(url)}
    value.socket.onmessage=event=>{const kind=JSON.parse(event.data).kind;if(kind==='connection.ready')value.ready=true;if(value.kinds.length<100)value.kinds.push(kind)}
    value.socket.onclose=()=>{value.closed=true}
    window.__sessionWitness=value
  },socketURL)
  await expect.poll(()=>page.evaluate(()=>window.__sessionWitness.ready),{timeout:15000}).toBe(true)
}

export async function closed(page) {
  await expect.poll(()=>page.evaluate(()=>window.__sessionWitness.closed),{timeout:15000}).toBe(true)
}

export async function replayDenied(browser,input,cookies) {
  const {context,page}=await document(browser,input)
  try {
    await context.addCookies(cookies)
    assert.equal((await request(page,'/me')).status,401)
    const upgrade=await context.request.get(socketURL.replace('wss:','https:'),{headers:{Origin:origin,
      Connection:'Upgrade',Upgrade:'websocket','Sec-WebSocket-Version':'13','Sec-WebSocket-Key':'dGhlIHNhbXBsZSBub25jZQ=='}})
    assert.equal(upgrade.status(),401)
  } finally {await context.close()}
}

export async function displayed(page,name) {
  await expect(page.getByTestId('app-shell')).toBeVisible()
  await openNavigation(page)
  await expect(page.locator('.user-footer-name')).toBeVisible()
  await expect(page.locator('.user-footer-name')).toHaveText(name)
}
