// Issue #648 owned browser screen recovery scenario.
// Only the OS-picker boundary is synthetic: after the owned SFU restart, voice
// recovers on its own while screen sharing stays stopped until an explicit start.
import assert from 'node:assert/strict'
import {api,expect,status} from '../client_lifecycle/request.mjs'
import {healthy,mediaControl} from '../push_to_talk/setup.mjs'
import {backendRoster} from './outages.mjs'
import {selectVisibleStream} from '../critical_client_acceptance/select_stream.mjs'

export async function screenRecovery(h,input,cases){
  const {sender,receiver}=h
  let stopped=false
  try{
    await sender.evaluate(()=>{
      const original=navigator.mediaDevices.getDisplayMedia.bind(navigator.mediaDevices)
      window.__qaScreenRecovery={original,captures:0,track:null,timer:null,stream:null}
      navigator.mediaDevices.getDisplayMedia=async()=>{
        const state=window.__qaScreenRecovery
        state.captures++
        const canvas=document.createElement('canvas');canvas.width=640;canvas.height=360
        const context=canvas.getContext('2d');let n=0
        const draw=()=>{context.fillStyle=++n%2?'#163d62':'#1d6144';context.fillRect(0,0,640,360)
          context.fillStyle='#fff';context.fillRect(n%500,80,50,50)}
        if(state.timer)clearInterval(state.timer)
        draw();state.timer=setInterval(draw,33)
        state.stream=canvas.captureStream(30)
        state.track=state.stream.getVideoTracks()[0]
        return state.stream
      }
    })
    const dock=sender.getByTestId('voice-dock')
    const launch=async()=>{
      await dock.getByRole('button',{name:'Начать демонстрацию экрана',exact:true}).click()
      const setup=sender.getByRole('dialog',{name:'Демонстрация экрана',exact:true})
      await setup.getByRole('radio',{name:'720p'}).check()
      await setup.getByRole('radio',{name:'30 FPS',exact:true}).check()
      await setup.getByRole('button',{name:'Начать трансляцию',exact:true}).click()
    }
    const advancing=async page=>{
      const frames=async()=>page.locator('video.screen-player')
        .evaluate(video=>video.videoWidth>0?video.getVideoPlaybackQuality().totalVideoFrames:0)
      await expect.poll(frames,{timeout:30000}).toBeGreaterThan(0)
      const first=await frames()
      await expect.poll(async()=>(await frames())>first,{timeout:10000}).toBe(true)
    }
    await launch()
    await expect(dock.getByRole('button',{name:'Остановить демонстрацию экрана',exact:true}))
      .toBeEnabled({timeout:30000})
    await selectVisibleStream(receiver)
    await advancing(receiver)
    await sender.screenshot({path:input.directory+'/screen-recovery-shared.png'})
    const stopStart=Date.now()
    await mediaControl(input,'/stop-sfu')
    stopped=true
    await expect(dock.locator('.voice-status'))
      .toHaveText('Восстанавливаем голосовое соединение',{timeout:45000})
    const recoveryStatusSeconds=(Date.now()-stopStart)/1000
    await mediaControl(input,'/start-sfu')
    stopped=false
    await healthy(sender);await healthy(receiver)
    const observedSeconds=(Date.now()-stopStart)/1000
    console.log('STAGE screen-recovery-observed-seconds:'+observedSeconds.toFixed(1))
    const sessions=await Promise.all([sender,receiver].map(page=>api(page,'/auth/session')))
    for(const session of sessions)status(session,200)
    const ids=sessions.map(session=>session.body.account_id)
    assert.ok(ids.every(id=>typeof id==='string'&&id.length>0),'Session account_id missing')
    assert.ok(ids[0]!==ids[1],'Session identities must differ')
    for(const page of [sender,receiver])
      await expect.poll(()=>backendRoster(page,h.room,ids),{timeout:60000}).toBe(true)
    const capture=await sender.evaluate(()=>({invocations:window.__qaScreenRecovery?.captures??-1,
      trackState:window.__qaScreenRecovery?.track?.readyState??'none'}))
    const counts=await Promise.all([dock.getByRole('button',{name:'Начать демонстрацию экрана',exact:true}).count(),
      dock.getByRole('button',{name:'Остановить демонстрацию экрана',exact:true}).count(),
      receiver.getByTestId('stream-select').count(),receiver.getByTestId('participant-screen-preview').count()])
    console.log('STAGE screen-recovery-viewer-state:'+JSON.stringify({sender_start:counts[0],sender_stop:counts[1],
      picker_invocations:capture.invocations,capture_track_readyState:capture.trackState,
      viewer_streams:counts[2],viewer_previews:counts[3]}))
    await expect(receiver.getByTestId('stream-select')).toHaveCount(0,{timeout:15000})
    await expect(receiver.getByTestId('participant-screen-preview')).toHaveCount(0,{timeout:15000})
    await expect.poll(()=>sender.evaluate(()=>window.__qaScreenRecovery?.track?.readyState),
      {timeout:30000}).toBe('ended')
    await expect.poll(()=>sender.evaluate(()=>window.__qaScreenRecovery.captures),{timeout:15000}).toBe(1)
    await sender.screenshot({path:input.directory+'/screen-recovery-stopped.png'})
    await expect(dock.getByRole('button',{name:'Начать демонстрацию экрана',exact:true}))
      .toBeEnabled({timeout:30000})
    await launch()
    await expect.poll(()=>sender.evaluate(()=>window.__qaScreenRecovery.captures),{timeout:15000}).toBe(2)
    await expect.poll(()=>sender.evaluate(()=>window.__qaScreenRecovery.track.readyState),
      {timeout:15000}).toBe('live')
    await expect(dock.getByRole('button',{name:'Остановить демонстрацию экрана',exact:true}))
      .toBeEnabled({timeout:30000})
    await expect(receiver.locator('[data-testid=participant-screen-preview]:visible').first())
      .toBeVisible({timeout:30000})
    await selectVisibleStream(receiver)
    await advancing(receiver)
    await sender.screenshot({path:input.directory+'/screen-recovery-restarted.png'})
    cases.push({name:'screen-recovery',roles:['sfu'],observed_seconds:observedSeconds,
      recovery_status_seconds:recoveryStatusSeconds,voice_restored:true,
      screen_stopped_until_explicit_start:true,viewer_screen_removed:true,
      original_capture_ended:true,picker_invocations_before_explicit_start:1,
      picker_invocations_after_restart:2,manual_restart:true,fresh_capture_decoded:true,
      backendRosterVerified:true,participant_count:ids.length})
  }finally{
    if(stopped)await mediaControl(input,'/start-sfu').catch(()=>undefined)
    await sender.evaluate(()=>{
      const state=window.__qaScreenRecovery
      if(!state)return
      navigator.mediaDevices.getDisplayMedia=state.original
      clearInterval(state.timer)
      state.stream?.getTracks().forEach(track=>track.stop())
      delete window.__qaScreenRecovery
    }).catch(()=>undefined)
  }
}
