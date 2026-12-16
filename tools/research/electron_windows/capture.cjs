const { captureRequest } = require('./policy.cjs');

function installCapture({ session, win, desktopCapturer, Menu, dialog, origin }) {
  let generation = 0;
  const invalidate = () => { generation++; };
  win.webContents.on('did-start-navigation', invalidate);
  win.on('closed', invalidate);
  session.setDisplayMediaRequestHandler(async (request, callback) => {
    const mark = value => win.webContents.emit('research-880-capture', value);
    mark({ stage: 'requested', ownedFrame: request.frame === win.webContents.mainFrame,
      originMatches: request.securityOrigin === origin || request.securityOrigin === origin + '/', gesture: request.userGesture, video: request.videoRequested });
    const current = ++generation;
    let completed = false;
    const finish = value => {
      if (completed) return;
      completed = true;
      callback(value);
    };
    const valid = () => !win.isDestroyed() && current === generation &&
      request.frame === win.webContents.mainFrame && captureRequest({
        owned: true, mainFrame: true, origin: request.securityOrigin,
        userGesture: request.userGesture, videoRequested: request.videoRequested,
      }, origin);
    if (!valid()) { mark({ stage: 'denied-policy' }); return finish(null); }
    try {
      const sources = await desktopCapturer.getSources({
        types: ['window', 'screen'], thumbnailSize: { width: 0, height: 0 },
      });
      if (!valid()) return finish(null);
      const chosen = await new Promise(resolve => {
        let selection = null;
        const menu = Menu.buildFromTemplate([
          { label: 'Отмена', click: () => resolve(null) },
          { type: 'separator' },
          ...sources.map(source => ({ label: source.name.slice(0, 120),
            click: () => { selection = source; resolve(source); } })),
        ]);
        menu.popup({ window: win, callback: () => resolve(selection) });
      });
      if (!chosen || !valid()) return finish(null);
      let audio;
      if (request.audioRequested) {
        const answer = await dialog.showMessageBox(win, {
          type: 'question', title: 'Исследование #880: область звука',
          message: 'Системный звук включает все приложения, а не только выбранное окно.',
          detail: 'Громкость Windows не меняется. Для проверки отдельного приложения используйте режим без звука.',
          buttons: ['Без звука', 'Весь системный звук', 'Отмена'], defaultId: 0, cancelId: 2,
        });
        if (answer.response === 2 || !valid()) return finish(null);
        if (answer.response === 1) audio = 'loopback';
      }
      if (!valid()) return finish(null);
      mark({ stage: 'provided', systemAudio: !!audio });
      finish({ video: chosen, ...(audio ? { audio } : {}) });
    } catch (error) { mark({ stage: 'error', type: error.name }); finish(null); }
  });
}

module.exports = { installCapture };
