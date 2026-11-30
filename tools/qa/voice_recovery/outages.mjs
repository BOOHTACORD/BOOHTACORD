import assert from 'node:assert/strict'
import {expect} from '../client_lifecycle/request.mjs'
import {healthy,bodyFocus,mediaControl} from '../push_to_talk/setup.mjs'
import {audio,sample} from '../push_to_talk/observe.mjs'

export async function outage(h,input,report,roles,seconds) {
  const name=roles.join('+')+'-'+seconds
  await bodyFocus(h.sender);await h.sender.keyboard.down('v')
  await audio(h.sender,h.receiver,true,report,name+'-before')
  const before=await sample(h.sender)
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
    restored_automatically:true,original_channel:true})
}
