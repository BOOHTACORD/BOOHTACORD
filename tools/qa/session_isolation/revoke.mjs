import {authenticate,closed,document,request,replayDenied,socket,assert} from './request.mjs'

export async function revokeMatrix(browser,input,cases) {
  const actor=await document(browser,input),peer=await document(browser,input),other=await document(browser,input)
  try {
    const owner=await authenticate(actor.page,'qa_admin',input.password)
    await authenticate(peer.page,'qa_admin',input.password)
    const outsider=await authenticate(other.page,'qa_switch_peer',input.password)
    const handle=(await request(peer.page,'/me/sessions')).body.sessions.find(row=>row.current).id
    const foreign=(await request(other.page,'/me/sessions')).body.sessions.find(row=>row.current).id
    await socket(peer.page)
    const cookies=await peer.context.cookies()
    const path='/me/sessions/'+handle
    assert.equal((await request(other.page,path,'DELETE',undefined,{'X-Account-ID':owner})).status,409)
    assert.equal((await request(actor.page,'/me/sessions/'+foreign,'DELETE',undefined,{'X-Account-ID':owner})).status,404)
    assert.equal((await request(actor.page,path,'DELETE',undefined,{'X-Account-ID':owner})).status,204)
    await peer.page.evaluate(()=>{window.__sessionWitness.kinds=[]})
    assert.equal((await request(actor.page,'/me','PATCH',{display_name:'QA verified owner'})).status,200)
    await replayDenied(browser,input,cookies)
    await closed(peer.page)
    const received=await peer.page.evaluate(()=>window.__sessionWitness.kinds.includes('member.profile.updated'))
    assert.equal(received,false,'Revoked socket received a later profile event')
    assert.equal((await request(actor.page,'/auth/session')).body.account_id,owner)
    assert.equal((await request(other.page,'/auth/session')).body.account_id,outsider)
    assert.equal((await request(actor.page,path,'DELETE',undefined,{'X-Account-ID':owner})).status,404)
    Object.assign(cases,{remote_revoke_http_denied:true,remote_revoke_ws_denied:true,
      remote_revoke_socket_closed:true,remote_revoke_siblings_preserved:true,
      revoked_socket_no_late_event:true,foreign_revoke_denied:true,stale_account_revoke_denied:true})
    assert.equal((await request(actor.page,'/me','PATCH',{display_name:'qa_admin'})).status,200)
  } finally {await Promise.all([actor.context.close(),peer.context.close(),other.context.close()])}
}
