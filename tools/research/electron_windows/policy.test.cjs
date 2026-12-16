const { test } = require('node:test');
const assert = require('node:assert/strict');
const { localOrigin, windowOptions, canNavigate, mediaPermission, captureRequest, certificateAllowed, displayPermission } = require('./policy.cjs');

test('only an exact HTTPS loopback fixture origin is accepted', () => {
  assert.equal(localOrigin('https://localhost:4910'), 'https://localhost:4910');
  for (const value of ['http://localhost:4910', 'https://boohta.top',
    'https://localhost.evil:4910', 'https://user:pass@localhost:4910',
    'https://localhost:4910/path', 'https://localhost:4910?x=1',
    'https://localhost:4910#x', 'file:///index.html']) {
    assert.throws(() => localOrigin(value), value);
  }
});

test('renderer has no Node, preload, webview or weakened web security', () => {
  const options = windowOptions('persist:issue880');
  assert.deepEqual(options.webPreferences, {
    partition: 'persist:issue880', sandbox: true, contextIsolation: true,
    nodeIntegration: false, nodeIntegrationInSubFrames: false,
    webviewTag: false, webSecurity: true, allowRunningInsecureContent: false,
  });
});

test('navigation and media grants are limited to the owned main frame', () => {
  const origin = 'https://localhost:4910';
  assert.equal(canNavigate(origin + '/app', origin), true);
  for (const value of ['https://evil.invalid', 'file:///a', 'javascript:alert(1)',
    'https://localhost:4910@evil.invalid', origin + '.evil/app']) {
    assert.equal(canNavigate(value, origin), false);
  }
  const request = { owned: true, mainFrame: true, origin, mediaTypes: ['audio'] };
  assert.equal(mediaPermission('media', request, origin), true);
  for (const change of [{ owned: false }, { mainFrame: false },
    { origin: 'https://evil.invalid' }, { mediaTypes: ['audio', 'video'] },
    { mediaTypes: [] }, { mediaTypes: undefined }]) {
    assert.equal(mediaPermission('media', { ...request, ...change }, origin), false);
  }
  assert.equal(mediaPermission('camera', request, origin), false);
  assert.equal(mediaPermission('clipboard-read', request, origin), false);
});

test('display capture requires current owned top frame and explicit gesture', () => {
  const origin = 'https://localhost:4910';
  const request = { owned: true, mainFrame: true, origin, userGesture: true, videoRequested: true };
  assert.equal(captureRequest(request, origin), true);
  for (const change of [{ owned: false }, { mainFrame: false },
    { origin: 'https://evil.invalid' }, { userGesture: false }, { videoRequested: false }]) {
    assert.equal(captureRequest({ ...request, ...change }, origin), false);
  }
});


test('Electron sha256/base64 leaf fingerprints match only the exact pinned digest', () => {
  const pin = 'ab'.repeat(32), origin = 'https://localhost:4910';
  const fingerprint = 'sha256/' + Buffer.from(pin, 'hex').toString('base64');
  assert.equal(certificateAllowed(origin, fingerprint, pin, origin), true);
  assert.equal(certificateAllowed(origin, fingerprint, 'cd'.repeat(32), origin), false);
  assert.equal(certificateAllowed('https://example.test', fingerprint, pin, origin), false);
  for (const invalid of ['sha256/short', fingerprint + '=', 'sha256/' + 'A'.repeat(43) + '?']) {
    assert.equal(certificateAllowed(origin, invalid, pin, origin), false);
  }
});


test('pinned LiveKit WSS is accepted without permitting WS or another TLS origin', () => {
  const pin = 'ab'.repeat(32), origin = 'https://localhost:4910';
  const fingerprint = 'sha256/' + Buffer.from(pin, 'hex').toString('base64');
  assert.equal(certificateAllowed('wss://localhost:4910/qa-sfu', fingerprint, pin, origin), true);
  for (const url of ['ws://localhost:4910/qa-sfu', 'wss://localhost:4911/qa-sfu', 'wss://example.test/qa-sfu', 'wss://user@localhost:4910/qa-sfu']) {
    assert.equal(certificateAllowed(url, fingerprint, pin, origin), false);
  }
  assert.equal(canNavigate('wss://localhost:4910/qa-sfu', origin), false);
});


test('display permission only delegates owned top-frame capture to the guarded picker', () => {
  const origin = 'https://localhost:4910', request = { owned: true, mainFrame: true, origin };
  assert.equal(displayPermission('display-capture', request, origin), true);
  for (const change of [{owned:false}, {mainFrame:false}, {origin:'https://example.test'}]) {
    assert.equal(displayPermission('display-capture', {...request,...change}, origin), false);
  }
  assert.equal(displayPermission('media', request, origin), false);
  assert.equal(displayPermission('clipboard-read', request, origin), false);
});


test('canonical serialized origins may have a trailing slash but no path or credentials', () => {
  const origin='https://localhost:4910';
  const request={owned:true,mainFrame:true,origin:origin+'/',userGesture:true,videoRequested:true};
  assert.equal(captureRequest(request,origin),true);
  for(const other of [origin+'/path',origin+'/?x=1','https://user@localhost:4910/']) {
    assert.equal(captureRequest({...request,origin:other},origin),false);
  }
});
