import {createRequire} from 'node:module';
import {fileURLToPath} from 'node:url';
import {createInterface} from 'node:readline';
import {socketHttpStatus,signalHttpStatus} from './signal_failure.mjs';
const root=fileURLToPath(new URL('../../../',import.meta.url));
const require=createRequire(root+'clients/web/package.json');
const {chromium}=require('@playwright/test');
const browser=await chromium.launch({headless:true,args:['--no-sandbox','--disable-dev-shm-usage']});
const page=await browser.newPage();
await page.goto('http://127.0.0.1:4880');
await page.addScriptTag({path:root+'clients/web/node_modules/livekit-client/dist/livekit-client.umd.js'});
let generation=0,status=0,resolveStatus=()=>{};
page.on('websocket',socket=>{const own=generation;socket.on('socketerror',value=>{
  if(own!==generation)return;
  status=socketHttpStatus(value);resolveStatus();
})});
const lines=createInterface({input:process.stdin,crlfDelay:Infinity});
try{
  for await(const line of lines){
    const command=JSON.parse(line);
    if(command.op==='exit')break;
    try{
      if(command.op==='connect'){
        generation++;status=0;
        const statusObserved=new Promise(resolve=>{resolveStatus=resolve});
        const url=new URL(command.url);
        if(url.protocol!=='ws:'||url.hostname!=='127.0.0.1'||url.port!=='4880')throw new Error('target');
        const value=await page.evaluate(async({url,token})=>{
          let phase='old-disconnect';
          try{
            if(window.qaRoom)await window.qaRoom.disconnect();
            window.qaRoom=new LivekitClient.Room({adaptiveStream:false,dynacast:false});
            phase='signal-connect';await window.qaRoom.connect(url,token,{autoSubscribe:false});
            phase='publish-data';await window.qaRoom.localParticipant.publishData(new Uint8Array([0]),{reliable:true});
            return {connected:true};
          }catch(error){
            return {error:'peer_operation_failed',phase,
              kind:['ConnectionError','TypeError','ReferenceError','TimeoutError','Error'].includes(error.name)?error.name:'OtherError',
              reason:Number.isInteger(error.reason)&&error.reason>=0&&error.reason<=7?error.reason:null,
              http_status:Number.isInteger(error.status)&&error.status>=100&&error.status<600?error.status:null};
          }
        },{url:command.url,token:command.token});
        if(value.error){
          if(!value.http_status)await Promise.race([statusObserved,new Promise(resolve=>setTimeout(resolve,100))]);
          value.http_status=signalHttpStatus(value.http_status,status);
        }
        process.stdout.write(JSON.stringify(value)+'\n');
      }else if(command.op==='disconnect'){
        await page.evaluate(async()=>{if(window.qaRoom)await window.qaRoom.disconnect()});
        process.stdout.write(JSON.stringify({disconnected:true})+'\n');
      }else process.stdout.write(JSON.stringify({error:'unknown_command'})+'\n');
    }catch(error){
      const kind=['ConnectionError','TypeError','ReferenceError','TimeoutError','Error'].includes(error.name)?error.name:'OtherError';
      const flags={};for(const word of ['signal','unsupported','ice','rtc','token','timeout','websocket','pc connection'])flags[word]=String(error.message).toLowerCase().includes(word);
      process.stdout.write(JSON.stringify({error:'peer_operation_failed',kind,flags})+'\n');
    }
  }
}finally{await browser.close();}
