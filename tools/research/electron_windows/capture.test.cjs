const {test}=require('node:test');
const assert=require('node:assert/strict');
const {EventEmitter}=require('node:events');
const {installCapture}=require('./capture.cjs');
function fixture(options={}){
 const contents=new EventEmitter();contents.mainFrame={};
 const win=new EventEmitter();win.webContents=contents;win.isDestroyed=()=>false;
 let handler,called=0;
 const source={id:'window:owned',name:'synthetic'};
 const session={setDisplayMediaRequestHandler(fn){handler=fn}};
 const Menu={buildFromTemplate(template){return{popup(){template[2].click()}}}};
 installCapture({session,win,Menu,origin:'https://localhost:4910',
 desktopCapturer:{async getSources(){called++;return options.sources?await options.sources():[source]}},
 dialog:{async showMessageBox(){return{response:options.response??0}}}});
 const request={frame:contents.mainFrame,securityOrigin:'https://localhost:4910',userGesture:true,videoRequested:true,audioRequested:true};
 return{request,contents,get called(){return called},run:patch=>new Promise(resolve=>handler({...request,...patch},resolve))};
}
test('foreign frame, wrong origin and missing gesture never enumerate sources',async()=>{
 for(const patch of [{frame:{}},{securityOrigin:'https://example.test'},{userGesture:false}]){
  const f=fixture();assert.equal(await f.run(patch),null);assert.equal(f.called,0);
 }
});
test('navigation invalidates pending OS source enumeration',async()=>{
 let release;const f=fixture({sources:()=>new Promise(resolve=>release=resolve)});
 const pending=f.run();f.contents.emit('did-start-navigation');release([{id:'window:owned',name:'synthetic'}]);
 assert.equal(await pending,null);
});
test('no sound is default; explicit system loopback never mutes the user',async()=>{
 const silent=await fixture().run();assert.equal(silent.video.id,'window:owned');assert.equal(silent.audio,undefined);
 const system=await fixture({response:1}).run();assert.equal(system.audio,'loopback');
 assert.equal(await fixture({response:2}).run(),null);
});
