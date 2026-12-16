const ORIGIN = 'https://localhost:4910';

function localOrigin(value) {
  if (value !== ORIGIN && value !== ORIGIN + '/') {
    throw new Error('Only the owned HTTPS fixture origin is permitted');
  }
  return ORIGIN;
}

function canNavigate(value, origin) {
  try {
    const url = new URL(value);
    return url.protocol === 'https:' && url.origin === origin && !url.username && !url.password;
  } catch { return false; }
}

function windowOptions(partition) {
  return {
    width: 1280, height: 800, title: 'BOOHTACORD Electron #880 — research',
    webPreferences: {
      partition, sandbox: true, contextIsolation: true,
      nodeIntegration: false, nodeIntegrationInSubFrames: false,
      webviewTag: false, webSecurity: true, allowRunningInsecureContent: false,
    },
  };
}

function ownedFrame(request, origin) {
  return request.owned === true && request.mainFrame === true && (request.origin === origin || request.origin === origin + '/');
}

function mediaPermission(permission, request, origin) {
  return permission === 'media' && ownedFrame(request, origin) &&
    Array.isArray(request.mediaTypes) && request.mediaTypes.length === 1 &&
    request.mediaTypes[0] === 'audio';
}

function displayPermission(permission, request, origin) {
  return permission === 'display-capture' && ownedFrame(request, origin);
}

function captureRequest(request, origin) {
  return ownedFrame(request, origin) && request.userGesture === true && request.videoRequested === true;
}

function certificateAllowed(url, fingerprint, expected, origin) {
  let endpoint;
  try { endpoint = new URL(url); } catch { return false; }
  if (endpoint.protocol === 'wss:') endpoint.protocol = 'https:';
  if (!canNavigate(endpoint.href, origin) || !/^[a-f0-9]{64}$/.test(expected) || typeof fingerprint !== 'string') return false;
  if (fingerprint.startsWith('sha256/')) {
    const encoded = fingerprint.slice(7);
    if (!/^[A-Za-z0-9+/]{43}=$/.test(encoded)) return false;
    const digest = Buffer.from(encoded, 'base64');
    return digest.length === 32 && digest.toString('base64') === encoded && digest.toString('hex') === expected;
  }
  return fingerprint.replaceAll(':', '').toLowerCase() === expected;
}

module.exports = { localOrigin, canNavigate, windowOptions, mediaPermission, captureRequest, certificateAllowed, displayPermission };
