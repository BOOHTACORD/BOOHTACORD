const fs = require('node:fs');
const path = require('node:path');
const { createRequire } = require('node:module');
const crypto = require('node:crypto');
const { delivery } = require('./measurement.cjs');
const root = path.resolve(__dirname, '../../..');
const requireWeb = createRequire(path.join(root, 'clients/web/package.json'));
const { chromium } = requireWeb('@playwright/test');
const delay = milliseconds => new Promise(resolve => setTimeout(resolve, milliseconds));

async function receiver(configuration) {
  const origin = 'https://localhost:4910';
  const patternBrowser = await chromium.launch({ headless: false, args: [
    '--start-fullscreen', '--disable-background-timer-throttling', '--disable-renderer-backgrounding',
  ] });
  let browser;
  try {
  const patternContext = await patternBrowser.newContext({ ignoreHTTPSErrors: true, viewport: null });
  const pattern = await patternContext.newPage();
  await pattern.goto(origin + '/_qa880/pattern');
  const windowControl = await patternContext.newCDPSession(pattern);
  const { windowId } = await windowControl.send('Browser.getWindowForTarget');
  await windowControl.send('Browser.setWindowBounds', { windowId, bounds: { windowState: 'fullscreen' } });
  await windowControl.detach();
  await pattern.waitForFunction(() => innerWidth === screen.width && innerHeight === screen.height);
  browser = await chromium.launch({ headless: true });
  const context = await browser.newContext({ ignoreHTTPSErrors: true });
  const page = await context.newPage();
  await page.goto(origin);
  const login = configuration.QA_RECEIVER_LOGIN || 'qa880_rx_' + crypto.randomBytes(4).toString('hex');
  async function request(method, route, body) {
    if (!route.startsWith('/api/v1/')) throw new Error('Owned API route required');
    const response = await context.request.fetch(origin + route, {
      method, headers: { Origin: origin }, ...(body === undefined ? {} : { data: body }),
    });
    return { status: response.status(), body: await response.json().catch(() => null) };
  }
  if (!configuration.QA_RECEIVER_LOGIN) {
    const registered = await request('POST', '/api/v1/auth/register', { login, password: configuration.QA_PASSWORD });
    if (![201, 204].includes(registered.status)) throw Object.assign(new Error('Synthetic receiver registration failed'), { code: 'QA_REGISTER_' + registered.status });
  }
  const logged = await request('POST', '/api/v1/auth/login', { login, password: configuration.QA_PASSWORD });
  if (logged.status !== 204) throw Object.assign(new Error('Synthetic receiver authentication failed'), { code: 'QA_LOGIN_' + logged.status });
  await page.addScriptTag({ path: path.join(root, 'clients/web/node_modules/livekit-client/dist/livekit-client.umd.js') });
  let lease;
  async function connect(channel) {
    if (lease) await request('DELETE', '/api/v1/voice/leases/' + lease);
    const admitted = await request('POST', '/api/v1/voice/channels/' + channel + '/leases', { transfer: configuration.QA_RECEIVER_TRANSFER === true });
    if (admitted.status !== 201) throw Object.assign(new Error('Receiver admission failed'), { code: 'QA_ADMISSION_' + admitted.status });
    lease = admitted.body.id;
    const credential = await request('POST', '/api/v1/voice/leases/' + lease + '/credential');
    if (credential.status !== 200) throw Object.assign(new Error('Receiver credential failed'), { code: 'QA_CREDENTIAL_' + credential.status });
    await page.evaluate(async ({ url, token }) => {
      if (window.qa880Room) await window.qa880Room.disconnect();
      const room = new LivekitClient.Room({ adaptiveStream: false, dynacast: false });
      window.qa880Room = room;
      window.qa880Frames = { generation: 0, subscriptions: 0 };
      room.on(LivekitClient.RoomEvent.TrackSubscribed, (track, publication) => {
        if (track.kind !== 'video' || publication.source !== LivekitClient.Track.Source.ScreenShare) return;
        const video = document.createElement('video');
        video.autoplay = true; video.muted = true; video.width = 640; video.height = 360;
        document.body.append(video); track.attach(video);
        const state = window.qa880Frames;
        state.generation++; state.subscriptions++; state.video = video; state.track = track;
        void video.play().catch(() => {});
      });
      await room.connect(url, token, { autoSubscribe: true });
    }, { url: credential.body.url, token: credential.body.token });
  }
  async function captureWindow(file) {
    const destination=path.resolve(file), owned=path.join(root,'.out')+path.sep;
    if(!destination.startsWith(owned)||!destination.endsWith('.png'))throw new Error('Owned synthetic-window capture required');
    const encoded=await page.evaluate(()=>{
      const video=window.qa880Frames?.video;
      if(!video?.videoWidth||!video?.videoHeight)throw new Error('No received video frame');
      const canvas=document.createElement('canvas');canvas.width=video.videoWidth;canvas.height=video.videoHeight;
      canvas.getContext('2d').drawImage(video,0,0);
      return canvas.toDataURL('image/png').split(',')[1];
    });
    fs.writeFileSync(destination,Buffer.from(encoded,'base64'));
  }
  async function measure(capturePrefix) {
    for (let attempt = 0; attempt < 50; attempt++) {
      if (await page.evaluate(() => (window.qa880Frames?.video?.videoWidth ?? 0) > 0)) break;
      await delay(100);
    }
    await delay(5000);
    const snapshot = () => page.evaluate(async () => {
      const state = window.qa880Frames, video = state?.video;
      let decoded=0,packets=0;
      const statistics=await state?.track?.getRTCStatsReport();
      statistics?.forEach(row=>{if(row.type==='inbound-rtp'&&(row.kind==='video'||row.mediaType==='video')){decoded+=row.framesDecoded??0;packets+=row.packetsReceived??0}});
      return { decoded,packets,total:video?.getVideoPlaybackQuality().totalVideoFrames??0,dropped:video?.getVideoPlaybackQuality().droppedVideoFrames??0, generation: state?.generation ?? 0, frames: video?.getVideoPlaybackQuality().totalVideoFrames ?? 0,
        width: video?.videoWidth ?? 0, height: video?.videoHeight ?? 0, clock: performance.now(),
        connected: window.qa880Room?.state === 'connected' };
    });
    const before = await snapshot();
    if(capturePrefix)await captureWindow(capturePrefix+'-before.png');
    await delay(20000);const after=await snapshot();
    if(capturePrefix)await captureWindow(capturePrefix+'-after.png');
    return { ...delivery(before,after), requested_fps:60, motion_source_frames:await pattern.evaluate(()=>window.framesDrawn),
      physical_audio: 'NOT_RUN', capture_audio: false };
  }
  async function close() {
    try { if (lease) await request('DELETE', '/api/v1/voice/leases/' + lease); }
    finally { await browser.close(); await patternBrowser.close(); }
  }
  return { connect, measure, close, page, request, context, pattern };
  } catch (error) {
    await browser?.close();
    await patternBrowser.close();
    throw error;
  }
}

module.exports = { receiver, delay };
