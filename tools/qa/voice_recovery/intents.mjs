import assert from 'node:assert/strict'
import {expect} from '../client_lifecycle/request.mjs'
import {healthy,bodyFocus,mediaControl} from '../push_to_talk/setup.mjs'
import {audio,sample} from '../push_to_talk/observe.mjs'

const leasePattern='**/api/v1/voice/channels/*/leases'
async function breakMedia(h,input){
  await mediaControl(input,'/stop-sfu')
  await expect(h.sender.getByRole('button',{name:'Отменить восстановление',exact:true}))
    .toBeVisible({timeout:60000})
}
export async function lostResponse(h,input,report){
  const attempts=[]
  await h.sender.route(leasePattern,async route=>{
    const response=await route.fetch(),body=await response.json()
    const request=route.request()
    attempts.push({status:response.status(),lease:body.id,
      intent:request.headers()['x-voice-recovery-intent'],transfer:request.postDataJSON().transfer})
    if(attempts.length===1&&response.status()===201)await route.abort('failed')
    else await route.fulfill({response})
  })
  try{
    await breakMedia(h,input)
    await expect.poll(()=>attempts.length,{timeout:90000}).toBeGreaterThan(0)
    await mediaControl(input,'/start-sfu')
    await healthy(h.sender);await healthy(h.receiver)
    assert.ok(attempts.length>=2)
    assert.equal(attempts[0].status,201);assert.equal(attempts[1].status,201)
    assert.ok(attempts[0].intent)
    assert.equal(attempts[1].intent,attempts[0].intent)
    assert.equal(attempts[1].lease,attempts[0].lease)
    assert.ok(attempts.every(a=>a.transfer===false))
    await bodyFocus(h.sender);await h.sender.keyboard.down('v')
    await audio(h.sender,h.receiver,true,report,'lost-response-media')
    await h.sender.keyboard.up('v');await audio(h.sender,h.receiver,false,report,'lost-response-released')
    report.push({name:'lost-response',statuses:attempts.map(a=>a.status),same_intent:true,same_lease:true,transfer:false})
  }finally{await h.sender.unroute(leasePattern)}
}
export async function cancelDelayed(h,input,report){
  let resolveAcquired,releaseReply
  const acquired=new Promise(resolve=>{resolveAcquired=resolve})
  const held=new Promise(resolve=>{releaseReply=resolve})
  let calls=0
  await h.sender.route(leasePattern,async route=>{
    const response=await route.fetch();calls++
    assert.equal(response.status(),201)
    resolveAcquired();await held
    await route.fulfill({response}).catch(()=>undefined)
  })
  try{
    await breakMedia(h,input);await acquired
    const cancelled=h.sender.waitForResponse(response=>response.request().method()==='DELETE'
      &&response.request().headers()['x-voice-recovery-channel'])
    await h.sender.getByRole('button',{name:'Отменить восстановление',exact:true}).click()
    const response=await cancelled
    assert.equal(response.status(),204)
    assert.equal(response.headers()['x-voice-recovery-cancelled'],'1')
    releaseReply();await mediaControl(input,'/start-sfu');await healthy(h.receiver)
    const before=await sample(h.sender)
    await h.sender.waitForTimeout(20000)
    const after=await sample(h.sender)
    assert.equal(calls,1);assert.equal(after.constructed,before.constructed);assert.equal(after.peers,0)
    await expect(h.sender.getByRole('button',{name:'Отменить восстановление',exact:true})).toHaveCount(0)
    await h.sender.screenshot({path:input.directory+'/cancelled.png'})
    report.push({name:'cancel-delayed-response',cancel_status:204,acknowledged:true,
      acquisitions:calls,observation_seconds:20,no_late_media:true})
  }finally{releaseReply();await h.sender.unroute(leasePattern)}
}
