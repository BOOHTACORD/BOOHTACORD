import {readFileSync,writeFileSync} from 'node:fs'
import {chromium,document,request,assert} from './request.mjs'
import {logoutMatrix,staleLogoutAndReply} from './logout.mjs'
import {revokeMatrix} from './revoke.mjs'
import {restoreOrdering,delayedProfile,inpageSwitch} from './switch.mjs'
import {delayedLogout} from './delayed_logout.mjs'

const input=JSON.parse(readFileSync(process.env.QA_INPUT,'utf8'))
const browser=await chromium.launch({headless:true})
const report={status:'FAIL',width:input.viewport.width,cases:{}}
let stage='registration'
try{
  const setup=await document(browser,input)
  try{assert.equal((await request(setup.page,'/auth/register','POST',{login:'qa_switch_peer',password:input.password})).status,201)}
  finally{await setup.context.close()}
  for(const [name,run] of [
    ['logout',logoutMatrix],['revoke',revokeMatrix],['stale-logout-and-reply',staleLogoutAndReply],
    ['restore-ordering',restoreOrdering],['delayed-profile',delayedProfile],
    ['delayed-logout',delayedLogout],['inpage-switch',inpageSwitch],
  ]){
    stage=name
    console.log('stage=session-isolation-'+name)
    await run(browser,input,report.cases)
  }
  report.status='PASS'
}catch(error){
  report.failure_stage=stage
  console.error('Session isolation failed at '+stage+' ('+error.name+')')
  console.error(String(error).split(input.password).join('[redacted]'))
  process.exitCode=1
}finally{
  await browser.close()
  writeFileSync(input.directory+'/browser.json',JSON.stringify(report,null,2)+'\n')
}
