import assert from 'node:assert/strict'
import {readFileSync,writeFileSync} from 'node:fs'
import {chromium,origin} from '../client_lifecycle/request.mjs'
import {setup} from '../push_to_talk/setup.mjs'
import {outage} from './outages.mjs'
import {maintenance} from './maintenance.mjs'
import {screenRecovery} from './screen_recovery.mjs'
import {lostResponse,cancelDelayed} from './intents.mjs'

assert.equal(origin,'https://localhost:4910')
const input=JSON.parse(readFileSync(process.env.QA_INPUT,'utf8'))
const browser=await chromium.launch({headless:true,args:[
  '--allow-loopback-in-peer-connection','--use-fake-device-for-media-stream',
  '--use-fake-ui-for-media-stream','--autoplay-policy=no-user-gesture-required',
  '--mute-audio','--use-file-for-fake-audio-capture='+input.signal,
]})
const result={status:'FAIL',cases:[],synthetic_microphone:true,actual_api:true,
  actual_sfu:true,independent_browser_contexts:true,human_audibility:'NOT_RUN'}
let stage='setup'
try{
  const h=await setup(browser,input)
  if (input.maintenance) {
    stage = 'maintenance'
    await maintenance(h, input, result.cases)
  } else if (input.screen_recovery) {
    stage = 'screen-recovery'
    await screenRecovery(h, input, result.cases)
  } else {
    for(const [roles,seconds] of input.outages){
      stage=roles.join('+')+'-'+seconds
      await outage(h,input,result.cases,roles,seconds)
    }
    stage='lost-response';await lostResponse(h,input,result.cases)
    stage='cancel-delayed';await cancelDelayed(h,input,result.cases)
  }
  result.status='PASS'
}catch(error){
  result.failure={stage,type:error.constructor.name,message:String(error.message).slice(0,500)}
  console.log('RECOVERY_FAILURE',stage,error.constructor.name)
  await browser.contexts()[0]?.pages()[0]?.screenshot({path:input.directory+'/failure.png'}).catch(()=>undefined)
  process.exitCode=1
}finally{
  await browser.close()
  writeFileSync(input.directory+'/scenario.json',JSON.stringify(result,null,2)+'\n')
}
