const {readFileSync}=require('node:fs');
const vm=require('node:vm');
const assert=require('node:assert/strict');
const {resolve}=require('node:path');
const root=process.env.BOOHTACORD_PORTAL_TEST_ROOT||resolve(__dirname,'../../..');
const html=readFileSync(process.argv[2]||resolve(root,'index.html'),'utf8');
const script=html.match(/<script>([\s\S]*?)<\/script>/)[1];
const repo='https://github.com/BOOHTACORD/BOOHTACORD/releases';
const catalog=JSON.parse(readFileSync(resolve(root,'deploy/client-updates/catalog.json')));
const platforms={windows:'Windows',android:'Android',macos:'Macintosh'};
assert.doesNotMatch(html,/\b(v)?\d+\.\d+\.\d+\b(?= · (?:ZIP|APK|Setup)|<\/strong>|["/])/);
async function run(doc,platform,valid) {
 const nodes=new Map();
 for(const m of html.matchAll(/<(?:a|span)\b([^>]+)>/g)) {
  const attrs=Object.fromEntries([...m[1].matchAll(/([\w-]+)="([^"]*)"/g)].map(x=>[x[1],x[2]]));
  const node={...attrs,hidden:/\bhidden\b/.test(m[1]),classList:{add(){}}};
  for(const k of ['id','data-download','data-direct-download','data-release','data-version'])
   if(attrs[k])nodes.set(k+':'+attrs[k],node);
 }
 const query=s=>{const m=s.match(/^\[([^=]+)="([^"]+)"\]$/);return m?nodes.get(m[1]+':'+m[2]):null;};
 let url;
 vm.runInNewContext(script,{navigator:{userAgent:platforms[platform]},document:{
  getElementById:id=>nodes.get('id:'+id),querySelector:query},URL,Date,
  fetch:async path=>{url=path;return {ok:!!doc,json:async()=>doc}}});
 await new Promise(resolve=>setImmediate(resolve));
 assert.equal(url,'./deploy/client-updates/catalog.json');
 const version=doc?.entries.find(row=>row.platform===platform)?.target.version;
 const tag=platform+'-v'+version;
 const destination=valid?repo+'/tag/'+tag:repo+'?q='+platform+'-v';
 for(const key of ['data-download:'+platform,'data-release:'+platform,'id:hero-download'])
  assert.equal(nodes.get(key).href,destination);
 const direct=nodes.get('data-direct-download:'+platform);
 assert.equal(direct.hidden,!valid);
 if(!valid)return assert.equal(direct.href,undefined);
 const file={windows:'boohtacord_desktop-stable-Setup.exe',macos:'BOOHTACORD-'+tag+'.zip',
  android:'BOOHTACORD-'+tag+'-arm64-v8a.apk'}[platform];
 assert.equal(direct.href,repo+'/download/'+tag+'/'+file);
 assert.equal(nodes.get('data-version:'+platform).textContent.split(' ')[0],'v'+version);
}
(async()=>{
 for(const platform of Object.keys(platforms)){
  await run(null,platform,false);
  await run(catalog,platform,true);
  const changed=structuredClone(catalog);
  const row=changed.entries.find(e=>e.platform===platform&&e.arch===(platform==='windows'?'x64':'arm64'));
  row.target.version='9.9.9';
  await run(changed,platform,false);
  row.target.action.url=repo+'/tag/'+platform+'-v9.9.9';
  await run(changed,platform,true);
  row.target.action.url+='?redirect=foreign';
  await run(changed,platform,false);
  row.target.action.url=repo+'/tag/'+platform+'-v9.9.9';
  row.state='withdrawn';
  await run(changed,platform,false);
 }
 console.log('PASS: stable downloads, Setup, catalog refresh and fallback');
})().catch(e=>{console.error(e.message.slice(0,200));process.exitCode=1;});
