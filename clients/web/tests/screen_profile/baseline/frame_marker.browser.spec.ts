import { expect, test } from '@playwright/test'
import { decodeFrameMarker, encodeFrameMarker } from './frame_marker'

test('numbered synthetic frames survive marker encoding and decoding', () => {
  for (const frame of [0, 1, 42, 2048, 65535]) {
    const luma = encodeFrameMarker(frame).map(bit => bit ? 255 : 0)
    expect(decodeFrameMarker(luma)).toBe(frame & 0xfff)
  }
  expect(decodeFrameMarker([0, 255, 0])).toBeNull()
})

test('scaled displaced synthetic marker retains its frame ID without assuming capture geometry', async ({page}) => {
 await page.goto('/tests/screen_profile/fixture.html')
 const values=await page.evaluate(async()=>{
  const {drawFrameMarker,readFrameMarker}=await import('/tests/screen_profile/baseline/frame_marker.ts')
  return [.5,1,1.5].map(scale=>{
   const source=document.createElement('canvas');source.width=640;source.height=360
   Object.defineProperties(source,{videoWidth:{value:640},videoHeight:{value:360}})
   const context=source.getContext('2d')!;context.fillStyle='#102030';context.fillRect(0,0,640,360)
   context.translate(52,70);context.scale(scale,scale);context.translate(-32,-128);drawFrameMarker(context,42)
   return readFrameMarker(source as unknown as HTMLVideoElement,document.createElement('canvas'))
  })
 })
 expect(values).toEqual([42,42,42])
})


test('numbered marker survives encoder-style downscale while rejecting absent or invalid signatures', async ({page}) => {
 await page.goto('/tests/screen_profile/fixture.html')
 const result=await page.evaluate(async()=>{
  const {drawFrameMarker,readFrameMarker,encodeFrameMarker}=await import('/tests/screen_profile/baseline/frame_marker.ts')
  const build=(frame:number|null,corruptSignature=false)=>{
   const source=document.createElement('canvas');source.width=1920;source.height=1080
   const context=source.getContext('2d')!
   context.fillStyle='#1267a3';context.fillRect(0,0,1920,1080)
   context.fillStyle='#ffffff';context.font='48px sans-serif'
   context.fillText(`Frame ${frame??'unknown'} | 12345 ms`,32,96)
   if(frame===null)return source
   if(!corruptSignature){drawFrameMarker(context,frame);return source}
   context.fillStyle='#ff00ff';context.fillRect(28,124,128,104)
   const bits=encodeFrameMarker(frame);bits[0]=!bits[0]
   bits.forEach((bit,index)=>{
    context.fillStyle=bit?'#ffffff':'#000000'
    context.fillRect(32+(index%5)*24,128+Math.floor(index/5)*24,24,24)
   })
   return source
  }
  // Reproduces the VP8 chroma-bleed condition: 1/6-scale cells at the documented
  // synthetic-source bit positions with the magenta border erased, so only the
  // nominal source-geometry read can recover the ID.
  const stripped=(frame:number|null,corruptSignature=false)=>{
   const observed=document.createElement('canvas');observed.width=320;observed.height=180
   const context=observed.getContext('2d')!
   context.fillStyle='#1267a3';context.fillRect(0,0,320,180)
   Object.defineProperties(observed,{videoWidth:{value:320},videoHeight:{value:180}})
   if(frame===null)return observed
   const bits=encodeFrameMarker(frame);if(corruptSignature)bits[0]=!bits[0]
   bits.forEach((bit,index)=>{
    context.fillStyle=bit?'#ffffff':'#000000'
    context.fillRect(5+4*(index%5),21+4*Math.floor(index/5),4,4)
   })
   return observed
  }
  const read=(source:HTMLCanvasElement,width:number,height:number)=>{
   const observed=document.createElement('canvas');observed.width=width;observed.height=height
   observed.getContext('2d')!.drawImage(source,0,0,width,height)
   Object.defineProperties(observed,{videoWidth:{value:width},videoHeight:{value:height}})
   return readFrameMarker(observed as unknown as HTMLVideoElement,document.createElement('canvas'))
  }
  return {
   originalResolution:read(build(42),1920,1080),
   downscaled:[1,42,4095].map(frame=>read(build(frame),320,180)),
   intermediateScale:read(build(42),426,240),
   absentMarker:[read(build(null),1920,1080),read(build(null),320,180)],
   invalidSignature:[read(build(42,true),1920,1080),read(build(42,true),320,180)],
   borderlessDownscale:[1,42,4095].map(frame=>read(stripped(frame),320,180)),
   borderlessAbsent:read(stripped(null),320,180),
   borderlessInvalidSignature:read(stripped(42,true),320,180),
  }
 })
 expect(result.originalResolution).toBe(42)
 expect(result.downscaled).toEqual([1,42,4095])
 expect(result.intermediateScale).toBe(42)
 expect(result.absentMarker).toEqual([null,null])
 expect(result.invalidSignature).toEqual([null,null])
 expect(result.borderlessDownscale).toEqual([1,42,4095])
 expect(result.borderlessAbsent).toBeNull()
 expect(result.borderlessInvalidSignature).toBeNull()
})

test('native viewer provenance leaves unobserved source counters unknown', async ({page}) => {
 await page.goto('/tests/screen_profile/native_stage.html')
 const sample=await page.evaluate(()=>(window as any).nativeStage.sample())
 expect(typeof sample.monotonicMs).toBe('number')
 expect(sample.inbound.layers).toEqual([])
 expect(sample.source).toBe('external-native-owned-window-fixture')
 expect(sample.generatedFrames).toBeNull()
 expect(sample.generatedFrameElapsedMs).toBeNull()
 expect(sample.sourceCounterReason).toBe('Viewer has no source capture counter; joined native receipt required')
 expect(sample).not.toHaveProperty('outbound')
 expect(sample).not.toHaveProperty('baselineProfileId')
})
