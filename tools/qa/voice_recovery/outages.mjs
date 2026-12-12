import assert from 'node:assert/strict'
import {api,expect,status} from '../client_lifecycle/request.mjs'
import {healthy,bodyFocus,mediaControl} from '../push_to_talk/setup.mjs'
import {audio,sample} from '../push_to_talk/observe.mjs'

export async function backendRoster(page,room,ids){
  return page.evaluate(async({room,ids})=>{
    try{
      const response=await fetch('/api/v2/voice/participants',{credentials:'same-origin',cache:'no-store'})
      if(response.status!==200)return false
      const body=await response.json()
      const row=(body.channels??[]).find(channel=>channel.channel_id===room)
      if(!row)return false
      const found=(row.participants??[]).map(participant=>participant.account_id)
      return found.length===ids.length&&ids.every(id=>found.includes(id))
    }catch{
      return false
    }
  },{room,ids})
}

export async function outage(h,input,report,roles,seconds) {
  const name=roles.join('+')+'-'+seconds
  const withApi=roles.includes('api')
  let ids=null
  let rosterElapsed=null
  await bodyFocus(h.sender);await h.sender.keyboard.down('v')
  await audio(h.sender,h.receiver,true,report,name+'-before')
  const before=await sample(h.sender)
  if(withApi){
    const sessions=await Promise.all([h.sender,h.receiver].map(page=>api(page,'/auth/session')))
    for(const session of sessions)status(session,200)
    ids=sessions.map(session=>session.body.account_id)
    assert.ok(ids.every(id=>typeof id==='string'&&id.length>0),'Session account_id missing')
    assert.ok(ids[0]!==ids[1],'Session identities must differ')
    for(const page of [h.sender,h.receiver])
      await expect.poll(()=>backendRoster(page,h.room,ids),{timeout:60000}).toBe(true)
  }
  for(const role of roles)await mediaControl(input,'/stop-'+role)
  const start=Date.now()
  if(roles.includes('sfu')){
    await expect(h.sender.getByTestId('voice-dock').locator('.voice-status'))
      .toHaveText('Восстанавливаем голосовое соединение',{timeout:45000})
    await expect(h.sender.getByRole('button',{name:'Отменить восстановление',exact:true})).toBeVisible()
    await h.sender.screenshot({path:input.directory+'/'+name+'-pending.png'})
  }
  while(Date.now()-start<seconds*1000){
    await h.sender.waitForTimeout(Math.min(15000,seconds*1000-(Date.now()-start)))
    console.log('OUTAGE_WAIT',name,Math.floor((Date.now()-start)/1000))
  }
  const actualSeconds=(Date.now()-start)/1000
  assert.ok(actualSeconds>=seconds)
  for(const role of [...roles].reverse())await mediaControl(input,'/start-'+role)
  await healthy(h.sender);await healthy(h.receiver)
  if(withApi){
    const rosterStart=Date.now()
    for(const page of [h.sender,h.receiver])
      await expect.poll(()=>backendRoster(page,h.room,ids),{timeout:60000}).toBe(true)
    for(const page of [h.sender,h.receiver]){
      const roster=page.getByTestId('voice-participants')
      await expect(roster).toBeVisible()
      await expect(roster.getByTestId('participant-card')).toHaveCount(2)
      await expect(roster.getByRole('status')).toHaveCount(0)
      await expect(page.getByTestId('connection-status')).toHaveCount(0,{timeout:60000})
      await expect(page.locator('.maintenance-banner')).toHaveCount(0,{timeout:60000})
    }
    rosterElapsed=Date.now()-rosterStart
  }
  await expect(h.sender.getByTestId('voice-dock').locator('.voice-dock-subtitle')).toContainText('PTT Voice')
  if(roles.includes('sfu')){
    await expect.poll(async()=>(await sample(h.sender)).constructed,{timeout:60000})
      .toBeGreaterThan(before.constructed)
    await audio(h.sender,h.receiver,false,report,name+'-no-fresh-key')
  }
  await h.sender.keyboard.up('v');await bodyFocus(h.sender);await h.sender.keyboard.down('v')
  await audio(h.sender,h.receiver,true,report,name+'-restored')
  await h.sender.keyboard.up('v');await audio(h.sender,h.receiver,false,report,name+'-released')
  await h.sender.screenshot({path:input.directory+'/'+name+'-restored.png'})
  report.push({name,roles,requested_seconds:seconds,observed_seconds:actualSeconds,
    restored_automatically:true,original_channel:true,
    ...(withApi?{participant_count:ids.length,backendRosterVerified:true,
      renderedRosterVerified:true,freshWorkspaceVerified:true,elapsedMs:rosterElapsed}:{})})
}
