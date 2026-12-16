const {test}=require('node:test');const assert=require('node:assert/strict');
const {delivery}=require('./measurement.cjs');
const base={generation:1,connected:true,width:1920,height:1080,clock:1000,decoded:100,packets:1000,total:900,dropped:0};
test('FPS uses inbound decoder progress rather than video total frames',()=>{
const value=delivery(base,{...base,clock:21000,decoded:120,packets:1100,total:1900});
assert.equal(value.frames_decoded,20);assert.equal(value.fps,1);assert.equal(value.video_element_total_frames,1000);
});
test('playback counters alone, replaced tracks and missing RTP do not pass delivery',()=>{
for(const change of [{decoded:100},{generation:2},{packets:1000},{connected:false}]){
assert.equal(delivery(base,{...base,clock:21000,decoded:120,packets:1100,total:1900,...change}).status,'FAIL');
}
});
