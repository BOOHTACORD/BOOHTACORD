// Issue #663 synthetic Web voice and screen-audio isolation.
import assert from 'node:assert/strict'
import {expect} from '../client_lifecycle/request.mjs'
import {selectVisibleStream} from '../critical_client_acceptance/select_stream.mjs'
import {bodyFocus} from './setup.mjs'

const MIC=.003,SCREEN=.0005,QUIET=.001

// Layered behavior only; recording, physical levels and system routing stay NOT_RUN.
async function rms(page,key){
  return page.evaluate(key=>{
    const item=window[key]
    if(!item)return null
    const data=new Float32Array(item.analyser.fftSize);item.analyser.getFloatTimeDomainData(data)
    const value=Math.sqrt(data.reduce((sum,x)=>sum+x*x,0)/data.length)
    return {value,finite:Number.isFinite(value),live:item.track.readyState==='live',connected:item.pc.connectionState==='connected'}
  },key)
}
async function voiceRms(page){
  return page.evaluate(()=>{
    let value=0
    for(const item of window.__ptt.incoming){
      if(item===window.__qaScreen||item.pc.connectionState!=='connected'||item.track.readyState!=='live')continue
      const data=new Float32Array(item.analyser.fftSize);item.analyser.getFloatTimeDomainData(data)
      value=Math.max(value,Math.sqrt(data.reduce((sum,x)=>sum+x*x,0)/data.length))
    }
    return value
  })
}
export async function screenAudio(h,input,report){
  const {sender:a,receiver:b}=h
  const dock=a.getByTestId('voice-dock')
  let held=false
  try{
    await bodyFocus(a)
    await a.keyboard.down('v');held=true
    await expect.poll(()=>b.evaluate(()=>{
      const item=window.__ptt.incoming.find(entry=>entry.pc.connectionState==='connected'&&entry.track.readyState==='live')
      if(!item)return false
      window.__qaMic=item
      return true
    }),{timeout:20000}).toBe(true)
    const mic=await b.evaluate(()=>({kind:window.__qaMic.track.kind,live:window.__qaMic.track.readyState==='live',connected:window.__qaMic.pc.connectionState==='connected'}))
    assert.equal(mic.kind,'audio');assert.ok(mic.live&&mic.connected)
    await expect.poll(async()=>{const value=await rms(b,'__qaMic');return value?value.value:0},{timeout:20000}).toBeGreaterThan(MIC)
    // Only the OS picker boundary is synthetic: moving canvas plus a quiet 440 Hz oscillator.
    await a.evaluate(()=>{
      const original=navigator.mediaDevices.getDisplayMedia.bind(navigator.mediaDevices)
      window.__qaShare={original,timer:null,sound:null,oscillator:null,stream:null}
      navigator.mediaDevices.getDisplayMedia=async()=>{
        const state=window.__qaShare
        const canvas=document.createElement('canvas');canvas.width=640;canvas.height=360
        const context=canvas.getContext('2d');let n=0
        const draw=()=>{context.fillStyle=++n%2?'#163d62':'#1d6144';context.fillRect(0,0,640,360);context.fillStyle='#fff';context.fillRect(n%500,80,50,50)}
        draw();state.timer=setInterval(draw,33)
        const stream=canvas.captureStream(30)
        state.sound=new AudioContext()
        const gain=state.sound.createGain(),destination=state.sound.createMediaStreamDestination()
        state.oscillator=state.sound.createOscillator();state.oscillator.frequency.value=440;gain.gain.value=.02
        state.oscillator.connect(gain).connect(destination);state.oscillator.start();await state.sound.resume()
        destination.stream.getAudioTracks().forEach(track=>stream.addTrack(track));state.stream=stream
        return stream
      }
    })
    await dock.getByRole('button',{name:'Начать демонстрацию экрана',exact:true}).click()
    const dialog=a.getByRole('dialog',{name:'Демонстрация экрана',exact:true})
    await dialog.getByRole('radio',{name:'720p'}).check()
    await dialog.getByRole('radio',{name:'30 FPS',exact:true}).check()
    await dialog.getByRole('button',{name:'Начать трансляцию',exact:true}).click()
    await expect(b.getByTestId('participant-screen-preview')).toBeVisible({timeout:30000})
    await selectVisibleStream(b)
    await expect.poll(()=>b.evaluate(()=>{
      const audio=document.querySelector('.screen-viewer audio')
      const tracks=audio?.srcObject?[...audio.srcObject.getAudioTracks()]:[]
      const item=window.__ptt.incoming.find(entry=>entry!==window.__qaMic&&tracks.includes(entry.track))
      if(!item)return false
      window.__qaScreen=item
      return true
    }),{timeout:30000}).toBe(true)
    await expect.poll(async()=>{
      const voice=await rms(b,'__qaMic'),screen=await rms(b,'__qaScreen')
      return Boolean(voice&&screen&&voice.finite&&screen.finite&&voice.live&&voice.connected&&screen.live&&screen.connected&&voice.value>MIC&&screen.value>SCREEN)
    },{timeout:20000}).toBe(true)
    const heldPair={mic:await rms(b,'__qaMic'),screen:await rms(b,'__qaScreen')}
    await a.keyboard.up('v');held=false
    await expect.poll(async()=>{
      const voice=await rms(b,'__qaMic'),screen=await rms(b,'__qaScreen')
      return Boolean(voice&&screen&&voice.finite&&screen.finite&&voice.value<QUIET&&screen.live&&screen.connected&&screen.value>SCREEN)
    },{timeout:20000}).toBe(true)
    const releasedPair={mic:await rms(b,'__qaMic'),screen:await rms(b,'__qaScreen')}
    const stop=dock.getByRole('button',{name:'Остановить демонстрацию экрана',exact:true})
    await expect(stop).toBeEnabled({timeout:30000})
    await stop.click()
    await expect.poll(()=>b.evaluate(()=>{
      const item=window.__qaScreen
      const audio=document.querySelector('.screen-viewer audio')
      const attached=Boolean(item&&audio&&audio.srcObject)&&[...audio.srcObject.getAudioTracks()].includes(item.track)
      return !item||!attached||item.track.readyState==='ended'
    }),{timeout:20000}).toBe(true)
    await bodyFocus(a)
    await a.keyboard.down('v');held=true
    await expect.poll(async()=>await voiceRms(b),{timeout:20000}).toBeGreaterThan(MIC)
    await a.keyboard.up('v');held=false
    await expect.poll(async()=>await voiceRms(b),{timeout:20000}).toBeLessThan(QUIET)
    report.push({name:'screen-audio-isolation',boundary:'synthetic OS picker only; owned API/SFU, production dock, dialog and viewer',mic_reference:mic,
      observations:{held:heldPair,released:releasedPair},screen_audio_detached_after_stop:true,fresh_press_reached_receiver:true,
      recording:'NOT_RUN',physical_level:'NOT_RUN',system_route:'NOT_RUN',human_audibility:'NOT_RUN'})
  }finally{
    if(held)await a.keyboard.up('v').catch(()=>undefined)
    await a.evaluate(()=>{
      const state=window.__qaShare
      if(!state)return
      navigator.mediaDevices.getDisplayMedia=state.original
      clearInterval(state.timer);state.stream?.getTracks().forEach(track=>track.stop())
      state.oscillator?.stop();void state.sound?.close();delete window.__qaShare
    }).catch(()=>undefined)
    await b.evaluate(()=>{delete window.__qaMic;delete window.__qaScreen}).catch(()=>undefined)
  }
}
