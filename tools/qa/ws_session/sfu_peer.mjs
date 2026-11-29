import {createRequire} from 'node:module';
import {fileURLToPath} from 'node:url';
import {createInterface} from 'node:readline';
const root=fileURLToPath(new URL('../../../',import.meta.url));
const require=createRequire(root+'clients/web/package.json');
const {chromium}=require('@playwright/test');
const browser=await chromium.launch({headless:true,args:['--no-sandbox','--disable-dev-shm-usage']});
const page=await browser.newPage();
await page.goto('http://localhost:4880');
await page.addScriptTag({path:root+'clients/web/node_modules/livekit-client/dist/livekit-client.umd.js'});
const lines=createInterface({input:process.stdin,crlfDelay:Infinity});
try{
  for await(const line of lines){
    const command=JSON.parse(line);
    if(command.op==='exit')break;
    try{
      if(command.op==='connect'){
        const url=new URL(command.url);
        if(url.protocol!=='ws:'||url.hostname!=='localhost'||url.port!=='4880')throw new Error('target');
        await page.evaluate(async({url,token})=>{
          if(window.qaRoom)await window.qaRoom.disconnect();
          window.qaRoom=new LivekitClient.Room({adaptiveStream:false,dynacast:false});
          await window.qaRoom.connect(url,token,{autoSubscribe:false});
          await window.qaRoom.localParticipant.publishData(new Uint8Array([0]),{reliable:true});
        },{url:command.url,token:command.token});
        process.stdout.write(JSON.stringify({connected:true})+'\n');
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
