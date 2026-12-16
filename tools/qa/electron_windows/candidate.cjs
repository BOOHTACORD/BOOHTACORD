const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const {createRequire}=require('node:module');
const req=createRequire(path.resolve(__dirname,'../../../clients/web/package.json'));
const {_electron}=req('@playwright/test');
const {receiver,delay}=require('./receiver.cjs');
const {sample}=require('./resources.cjs');
let setupStage='configuration';
(async()=>{
const root=path.resolve(__dirname,'../../..');process.chdir(root);
const config=JSON.parse(fs.readFileSync(process.argv[2]??'.out/defines880.json','utf8'));
const channel=JSON.parse(fs.readFileSync(path.join(config.QA_880_OUTPUT,'phase.json'),'utf8')).channel;
const out='.out/electron880-run';fs.mkdirSync(out,{recursive:false});
const minimized=process.argv.includes('--minimized');
const report={status:'RUNNING',cases:[],resources:[],physical_audio:'NOT_RUN',visibility:minimized?'minimized capture':'foreground capture'};
setupStage='receiver-bootstrap';const observation=await receiver(config);setupStage='receiver-connect';try{await observation.connect(channel)}catch(error){await observation.close();throw error}
const env={...process.env};delete env.ELECTRON_RUN_AS_NODE;
const launchOptions={chromiumSandbox:true,executablePath:path.resolve('.out/electron880-package/electron.exe'),
args:['--origin=https://localhost:4910','--certificate-sha256='+config.QA_CERT_SHA256,'--profile=acceptance880-'+Date.now()],env,timeout:60000};
setupStage='electron-launch';let electron;try{electron=await _electron.launch(launchOptions)}catch(error){await observation.close();throw error}
try{
 report.runtime=await electron.evaluate(()=>({versions:process.versions,arch:process.arch,platform:process.platform}));
 const page=await electron.firstWindow();await page.waitForURL('https://localhost:4910/');await page.waitForLoadState('domcontentloaded');
 const secure=await page.evaluate(()=>({node:typeof window.require,process:typeof window.process,origin:location.origin}));
 report.renderer_observation=secure;
 if(secure.node!=='undefined'||secure.process!=='undefined'||secure.origin!=='https://localhost:4910')throw new Error('Renderer isolation failed');
 report.cases.push({case:'sandbox-runtime',status:'PASS',...secure});
 const options=await electron.evaluate(({BrowserWindow})=>BrowserWindow.getAllWindows()[0].webContents.getLastWebPreferences());
 report.native_isolation={sandbox:options.sandbox,contextIsolation:options.contextIsolation,nodeIntegration:options.nodeIntegration,webviewTag:options.webviewTag};
 if(!options.sandbox||!options.contextIsolation||options.nodeIntegration||options.webviewTag)throw new Error('Native isolation options failed');
 const login=config.QA_CANDIDATE_LOGIN||'qa880_el_'+crypto.randomBytes(4).toString('hex');
 if(!config.QA_CANDIDATE_LOGIN){
  const registered=await observation.request('POST','/api/v1/auth/register',{login,password:config.QA_PASSWORD});
  if(registered.status!==201)throw new Error('Candidate synthetic registration failed');
 }
 report.step='login-fields';
 await page.getByLabel('Логин',{exact:true}).fill(login);
 await page.getByLabel('Пароль',{exact:true}).fill(config.QA_PASSWORD);
 report.step='login-submit';
 await page.locator('form').getByRole('button',{name:'Войти',exact:true}).click();
 report.step='authenticated-readiness';
 await page.waitForFunction(()=>document.querySelector('#app')?.__vue_app__?.config.globalProperties.$pinia._s.get('voice-connection')?.canJoin===true);
 const voice=(action,arg)=>page.evaluate(async({action,arg})=>{
 const v=document.querySelector('#app').__vue_app__.config.globalProperties.$pinia._s.get('voice-connection');
 if(action==='join')await v.join(arg,false,'listener');
 else if(action==='screen')await v.startScreen('P1080_60','motion');
 else if(action==='stop')await v.stopScreen();
 else if(action==='leave')await v.leave();
 else if(action==='deafen')await v.toggleDeafen();
 return {state:v.state,channel:v.active?.channelId??null,screen:v.screenState,recovering:v.recovering,error:v.error,screenError:v.screenError,deafened:v.deafened,microphoneMuted:v.microphoneMuted};
 },{action,arg});
 report.step='auth-cookie-security';
 const cookies=await electron.evaluate(async({BrowserWindow})=>BrowserWindow.getAllWindows()[0].webContents.session.cookies.get({}));
 const sessionCookie=cookies.find(cookie=>cookie.httpOnly&&cookie.secure);
 if(!sessionCookie)throw new Error('Secure HttpOnly session cookie absent');
 report.cases.push({case:'secure-cookie',status:'PASS',httpOnly:true,secure:true,sameSite:sessionCookie.sameSite});
 report.step='foreign-origin';
 const forbidden=await electron.context().request.post('https://localhost:4910/api/v1/voice/channels/'+channel+'/leases',{headers:{Origin:'https://example.test',Cookie:cookies.map(cookie=>cookie.name+'='+cookie.value).join('; ')},data:{},ignoreHTTPSErrors:true});
 if(forbidden.status()!==403)throw new Error('Foreign Origin was not rejected');
 report.cases.push({case:'foreign-origin',status:'PASS',http_status:403});
 const aclStatus=await page.evaluate(async()=> (await fetch('/api/v1/admin/categories',{method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify({name:'Issue880 forbidden member category'})})).status);
 report.cases.push({case:'member-admin-acl',status:aclStatus===403?'PASS':'FAIL',http_status:aclStatus});
 report.step='camera-denial';
 const camera=await page.evaluate(async()=>{try{const stream=await navigator.mediaDevices.getUserMedia({video:true});stream.getTracks().forEach(track=>track.stop());return 'UNEXPECTED_GRANT'}catch(e){return e.name}});
 if(!['NotAllowedError','NotFoundError'].includes(camera))throw new Error('Camera permission denial failed');
 report.cases.push({case:'camera-denied',status:camera==='NotAllowedError'?'PASS':'NOT_RUN',error:camera});
 report.step='voice-connect';
 const joined=Date.now();const initial=await voice('join',channel);report.voice_initial={state:initial.state,has_channel:initial.channel!==null,error_present:!!initial.error};
 await page.waitForFunction(()=>document.querySelector('#app').__vue_app__.config.globalProperties.$pinia._s.get('voice-connection').active!==null);
 report.cases.push({case:'voice-connect',status:'PASS',milliseconds:Date.now()-joined,physical_audio:'NOT_RUN'});
 await page.screenshot({path:out+'/listener.png'});
 report.resources.push({case:'voice',...await sample(electron.process().pid,30)});
 for(const mode of ['window','screen']){
 report.step='capture-'+mode;
 try {
 await electron.evaluate(({Menu,dialog,BrowserWindow},mode)=>{
 globalThis.qa880CaptureDiagnostics=[];const contents=BrowserWindow.getAllWindows()[0].webContents;contents.removeAllListeners('research-880-capture');contents.on('research-880-capture',value=>qa880CaptureDiagnostics.push(value));
 const original=globalThis.qa880MenuBuilder??Menu.buildFromTemplate;globalThis.qa880MenuBuilder=original;
 Menu.buildFromTemplate=function(template){const menu=original.call(Menu,template);menu.popup=()=>{
 const items=template.filter(i=>i.click&&i.label!=='Отмена');
 const chosen=mode==='window'?items.find(i=>i.label.startsWith('Issue880 Synthetic Motion')):items.find(i=>/Screen|Экран|Display/i.test(i.label));
 if(!chosen)throw new Error('Owned capture choice missing');chosen.click();};return menu;};
 dialog.showMessageBox=async()=>({response:0,checkboxChecked:false});
 },mode);
 const start=await voice('screen');
 report.capture_attempts??=[];report.capture_attempts.push({mode,state:start.screen,error_present:!!start.screenError,diagnostics:await electron.evaluate(()=>globalThis.qa880CaptureDiagnostics)});
 if(start.screen!=='SHARING')throw new Error('Candidate capture failed: '+start.screen+' '+(start.screenError??''));
 if(minimized)await electron.evaluate(({BrowserWindow})=>BrowserWindow.getAllWindows()[0].minimize());
 await observation.pattern.bringToFront();
 fs.writeFileSync(out+'/phase.json',JSON.stringify({phase:mode}));
 console.log('CANDIDATE880_PHASE',mode);
 if(process.argv.includes('--scene-ready')){const marker=out+'/'+mode+'-scene-ready';for(let n=0;n<150&&!fs.existsSync(marker);n++)await delay(100);if(!fs.existsSync(marker))throw new Error('Foreground scene was not confirmed')}
 const [media,resources]=await Promise.all([observation.measure(mode==='window'?out+'/window-receiver':undefined),sample(electron.process().pid,30)]);
 report.cases.push({case:mode+'-capture',...media});report.resources.push({case:mode,...resources});
 }catch(error){report.cases.push({case:mode+'-capture',status:'FAIL',failure_type:error.name})}
 finally{await voice('stop');await electron.evaluate(({BrowserWindow})=>BrowserWindow.getAllWindows()[0].restore());await delay(2000)}
 }
 const deafened=await voice('deafen');const restored=await voice('deafen');
 report.cases.push({case:'listener-deafen-restore',status:deafened.deafened&&!restored.deafened&&restored.microphoneMuted?'PASS':'FAIL'});
 for(const role of ['api','sfu']){
 report.step='restart-'+role;
 const control=async action=>{const r=await fetch(config.QA_CONTROL_URL+'/'+action+'-'+role,{method:'POST',headers:{Authorization:'Bearer '+config.QA_CONTROL_TOKEN}});if(r.status!==204)throw new Error('Owned control failed')};
 await control('stop');await delay(10000);await control('start');
 await page.waitForFunction(channel=>{const v=document.querySelector('#app').__vue_app__.config.globalProperties.$pinia._s.get('voice-connection');return v.active?.channelId===channel&&!v.recovering&&['CONNECTED','LISTENER'].includes(v.state)},channel,{timeout:90000});
 report.cases.push({case:'restart-'+role,status:'PASS',same_channel:true});
 if(role==='sfu'){let ready=false,code;for(let attempt=0;attempt<10;attempt++){try{await observation.connect(channel);ready=true;break}catch(error){code=error.code;await delay(1200)}}report.cases.push({case:'observer-rejoin',status:ready?'PASS':'FAIL',failure_code:ready?undefined:code})}
 }
 report.step='explicit-leave';
 try{await voice('leave')}catch(error){report.leave_exception_type=error.name}
 await delay(10000);
 const left=await voice('state');report.leave_observation={state:left.state,has_channel:left.channel!==null,recovering:left.recovering};
 report.cases.push({case:'explicit-leave',status:left.channel===null&&!report.leave_exception_type?'PASS':'FAIL',late_rejoin:left.channel!==null});
 report.step='profile-flush';
 await electron.evaluate(async({BrowserWindow})=>BrowserWindow.getAllWindows()[0].webContents.session.cookies.flushStore());
 report.step='profile-relaunch';
 await electron.close();electron=await _electron.launch(launchOptions);
 const reopened=await electron.firstWindow();await reopened.waitForURL('https://localhost:4910/');await reopened.waitForLoadState('domcontentloaded');
 const sessionStatus=await reopened.evaluate(async()=> (await fetch('/api/v1/auth/session',{credentials:'same-origin',cache:'no-store'})).status);
 report.cases.push({case:'profile-session-restart',status:sessionStatus===200?'PASS':'FAIL',http_status:sessionStatus});
 report.status='COMPLETE';
}catch(e){report.status='FAIL';report.error_type=e.name;report.failure_code=e.code;process.exitCode=1;console.error('CANDIDATE880_FAILED',e.name)}
finally{fs.writeFileSync(out+'/report.json',JSON.stringify(report,null,2));await electron.close();await observation.close()}
})().catch(e=>{console.error('CANDIDATE880_SETUP_FAILED',e.name,e.code??'',setupStage);process.exitCode=1});
