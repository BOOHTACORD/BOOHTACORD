const { app, BrowserWindow, desktopCapturer, dialog, Menu } = require('electron');
const path = require('node:path');
const { localOrigin, canNavigate, windowOptions, mediaPermission, certificateAllowed, displayPermission } = require('./policy.cjs');
const { openProfile, APPLICATION } = require('./profile.cjs');
const { installCapture } = require('./capture.cjs');

function argument(name, fallback) {
  const values = process.argv.filter(value => value.startsWith('--' + name + '='));
  if (values.length > 1) throw new Error('Duplicate research argument');
  return values.length ? values[0].slice(name.length + 3) : fallback;
}

const origin = localOrigin(argument('origin', 'https://localhost:4910'));
const pin = argument('certificate-sha256', '');
if (!/^[a-f0-9]{64}$/.test(pin)) throw new Error('Explicit fixture certificate pin required');
app.setName('BOOHTACORD-Electron-880-research');
app.setAppUserModelId(APPLICATION);
const profile = openProfile(path.join(app.getPath('appData'), 'BOOHTACORD-Electron-880-research'),
  argument('profile', 'default'));
app.setPath('userData', profile);
app.setPath('sessionData', profile);
if (!app.requestSingleInstanceLock()) app.quit();
else app.whenReady().then(async () => {
  const win = new BrowserWindow(windowOptions('persist:research-880'));
  const session = win.webContents.session;
  let microphoneGranted = false;
  app.on('certificate-error', (event, contents, url, error, certificate, callback) => {
    if (contents === win.webContents && certificateAllowed(url, certificate.fingerprint, pin, origin)) {
      event.preventDefault(); callback(true);
    } else callback(false);
  });
  session.setPermissionCheckHandler((contents, permission, requestingOrigin, details) =>
    displayPermission(permission, {owned:contents===win.webContents, mainFrame:details.isMainFrame, origin:requestingOrigin}, origin) ||
    microphoneGranted && mediaPermission(permission, {
      owned: contents === win.webContents, mainFrame: details.isMainFrame,
      origin: requestingOrigin, mediaTypes: details.mediaType === 'audio' ? ['audio'] : [],
    }, origin));
  session.setPermissionRequestHandler(async (contents, permission, callback, details) => {
    const requestOrigin = (() => { try { return new URL(details.requestingUrl).origin; } catch { return ''; } })();
    if (displayPermission(permission, {owned:contents===win.webContents, mainFrame:details.isMainFrame, origin:requestOrigin}, origin)) return callback(true);
    const allowed = mediaPermission(permission, {
      owned: contents === win.webContents, mainFrame: details.isMainFrame,
      origin: (() => { try { return new URL(details.requestingUrl).origin; } catch { return ''; } })(),
      mediaTypes: details.mediaTypes,
    }, origin);
    if (!allowed) return callback(false);
    const answer = await dialog.showMessageBox(win, {
      type: 'question', title: 'Исследование #880', message: 'Разрешить микрофон для тестового звонка?',
      buttons: ['Запретить', 'Разрешить'], defaultId: 0, cancelId: 0,
    });
    microphoneGranted = !win.isDestroyed() && answer.response === 1;
    callback(microphoneGranted);
  });
  session.on('will-download', event => event.preventDefault());
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  win.webContents.on('will-navigate', event => { if (!canNavigate(event.url, origin)) event.preventDefault(); });
  win.webContents.on('will-frame-navigate', event => {
    if (!event.isMainFrame || !canNavigate(event.url, origin)) event.preventDefault();
  });
  win.webContents.on('page-title-updated', event => {
    event.preventDefault(); win.setTitle('BOOHTACORD Electron #880 — research');
  });
  win.webContents.on('will-attach-webview', event => event.preventDefault());
  installCapture({ session, win, desktopCapturer, Menu, dialog, origin });
  Menu.setApplicationMenu(null);
  await win.loadURL(origin);
});
app.on('window-all-closed', () => app.quit());
