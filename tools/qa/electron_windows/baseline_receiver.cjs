const fs=require('node:fs'),path=require('node:path');
const {receiver,delay}=require('./receiver.cjs');
const {findProcess,sample,minimizeOwned,restoreOwned}=require('./resources.cjs');
(async()=>{
 process.chdir(path.resolve(__dirname,'../../..'));
 const config=JSON.parse(fs.readFileSync(process.argv[2]??'.out/defines880.json','utf8'));
 const output=config.QA_880_OUTPUT;
 const minimized=process.argv.includes('--minimized');
 const observation=await receiver(config);let connected=false,last='',report={status:'RUNNING',cases:[],resources:[]};
 try{
  const deadline=Date.now()+1800000;
  while(Date.now()<deadline){
   let phase;try{phase=JSON.parse(fs.readFileSync(path.join(output,'phase.json'),'utf8'))}catch{await delay(200);continue}
   if(phase.phase===last){await delay(200);continue}last=phase.phase;console.log('NATIVE880_PHASE',last);
   if(last==='await-receiver'&&!connected){await observation.connect(phase.channel);connected=true;fs.writeFileSync(path.join(output,'receiver-ready'),'owned')}
   if(['voice','window','screen'].includes(last)){
    if(last!=='voice')await observation.pattern.bringToFront();
    if(last!=='voice'&&process.argv.includes('--scene-ready')){
     const marker=path.join(output,last+'-scene-ready');for(let n=0;n<150&&!fs.existsSync(marker);n++)await delay(100);
     if(!fs.existsSync(marker))throw new Error('Foreground scene was not confirmed');
    }
    const executable=process.argv[3]??path.resolve('clients/flutter/build/windows/x64/runner/Debug/boohtacord_desktop.exe');
    const found=await findProcess(executable);
    const pid=Array.isArray(found)?found[0]:found;if(!pid)throw new Error('Owned native baseline process missing');
    if(minimized&&last!=='voice'&&!(await minimizeOwned(pid,executable)))throw new Error('Owned native window did not minimize');
    const [result,resources]=await Promise.all([last==='voice'?Promise.resolve(null):observation.measure(last==='window'?path.join(output,'window-receiver'):undefined),sample(pid,30)]);
    if(minimized&&last!=='voice'&&!(await restoreOwned(pid,executable)))throw new Error('Owned native window did not restore');
    report.resources.push({case:last,...resources});
    if(result){report.cases.push({case:last,...result});console.log('NATIVE880_RECEIVER',JSON.stringify(report.cases.at(-1)));}
    fs.writeFileSync(path.join(output,'receiver-report.json'),JSON.stringify(report,null,2));
   }
   if(last==='restart-sfu'){
    await delay(12000);for(let n=0;n<10;n++){try{await observation.connect(phase.channel);break}catch{await delay(1000)}}
   }
   if(last==='complete'){report.status='COMPLETE';break}
  }
 if(report.status!=='COMPLETE')throw new Error('Native baseline did not complete');
 }finally{fs.writeFileSync(path.join(output,'receiver-report.json'),JSON.stringify(report,null,2));await observation.close()}
})().catch(error=>{console.error('NATIVE880_OBSERVER_FAILED',error.name);process.exitCode=1});
