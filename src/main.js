const { app, BrowserWindow, desktopCapturer, screen, ipcMain } = require('electron');
const path = require('path');
const fs = require('fs');

const args = process.argv.slice(1);
const argValue = (name) => {
  const hit = args.find((a) => a.startsWith(`--${name}=`));
  return hit ? hit.slice(name.length + 3) : null;
};
const selftestDir = argValue('selftest');
const useFake = args.includes('--fake');

let win = null;
let shotPng = null;

async function captureDesktop() {
  const d = screen.getPrimaryDisplay();
  const size = {
    width: Math.round(d.size.width * d.scaleFactor),
    height: Math.round(d.size.height * d.scaleFactor),
  };
  const sources = await desktopCapturer.getSources({ types: ['screen'], thumbnailSize: size });
  const src = sources.find((s) => s.display_id === String(d.id)) || sources[0];
  if (!src || src.thumbnail.isEmpty()) return null;
  return src.thumbnail.toPNG();
}

function timestamp() {
  const n = new Date();
  const p = (v) => String(v).padStart(2, '0');
  return `${n.getFullYear()}${p(n.getMonth() + 1)}${p(n.getDate())}-${p(n.getHours())}${p(n.getMinutes())}${p(n.getSeconds())}`;
}

ipcMain.handle('get-shot', () => ({
  png: useFake ? null : shotPng,
  selftest: !!selftestDir,
}));

ipcMain.handle('save-png', (_e, bytes) => {
  const dir = selftestDir || path.join(app.getPath('pictures'), 'Wreckspace');
  fs.mkdirSync(dir, { recursive: true });
  const file = path.join(dir, `wreck-${timestamp()}.png`);
  fs.writeFileSync(file, Buffer.from(bytes));
  return file;
});

ipcMain.handle('snap', async (_e, name) => {
  const img = await win.webContents.capturePage();
  fs.mkdirSync(selftestDir, { recursive: true });
  const file = path.join(selftestDir, `${name}.png`);
  fs.writeFileSync(file, img.toPNG());
  return file;
});

ipcMain.on('log', (_e, msg) => {
  process.stdout.write(`${msg}\n`);
});

ipcMain.on('quit', (_e, code) => {
  app.exit(typeof code === 'number' ? code : 0);
});

async function start() {
  if (!useFake) shotPng = await captureDesktop();

  if (selftestDir) {
    win = new BrowserWindow({
      width: 1920,
      height: 1080,
      show: false,
      useContentSize: true,
      webPreferences: {
        preload: path.join(__dirname, 'preload.js'),
        offscreen: true,
        backgroundThrottling: false,
      },
    });
    win.webContents.setFrameRate(60);
    win.webContents.on('console-message', (e) => {
      process.stdout.write(`[renderer] ${e.message}\n`);
    });
    win.webContents.on('render-process-gone', (_e, d) => {
      process.stdout.write(`RENDERER GONE ${d.reason}\n`);
      app.exit(3);
    });
    await win.loadFile(path.join(__dirname, 'index.html'), { query: { selftest: '1' } });
    return;
  }

  const d = screen.getPrimaryDisplay();
  win = new BrowserWindow({
    x: d.bounds.x,
    y: d.bounds.y,
    width: d.bounds.width,
    height: d.bounds.height,
    frame: false,
    kiosk: true,
    thickFrame: false,
    enableLargerThanScreen: true,
    resizable: false,
    movable: false,
    show: false,
    backgroundColor: '#000000',
    title: 'Wreckspace',
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      backgroundThrottling: false,
    },
  });
  win.setAlwaysOnTop(true, 'screen-saver');
  win.setMenu(null);
  win.once('ready-to-show', () => {
    win.setBounds(d.bounds);
    win.show();
    win.setKiosk(true);
    win.focus();
  });
  const peekDir = argValue('peek');
  if (peekDir) {
    setTimeout(async () => {
      const wc = win.webContents;
      const cx = Math.round(d.bounds.width / 2), cy = Math.round(d.bounds.height / 2);
      wc.sendInputEvent({ type: 'keyDown', keyCode: '2' });
      wc.sendInputEvent({ type: 'char', keyCode: '2' });
      wc.sendInputEvent({ type: 'keyUp', keyCode: '2' });
      wc.sendInputEvent({ type: 'mouseMove', x: cx - 200, y: cy });
      wc.sendInputEvent({ type: 'mouseDown', x: cx - 200, y: cy, button: 'left', clickCount: 1 });
      for (let i = 0; i <= 20; i++) {
        await new Promise((r) => setTimeout(r, 30));
        wc.sendInputEvent({ type: 'mouseMove', x: cx - 200 + i * 20, y: cy, button: 'left', modifiers: ['leftButtonDown'] });
      }
      wc.sendInputEvent({ type: 'mouseUp', x: cx + 200, y: cy, button: 'left', clickCount: 1 });
      await new Promise((r) => setTimeout(r, 150));
      const img = await win.webContents.capturePage();
      fs.mkdirSync(peekDir, { recursive: true });
      fs.writeFileSync(path.join(peekDir, 'peek.png'), img.toPNG());
      const info = await win.webContents.executeJavaScript('JSON.stringify(window.Wreck && window.Wreck.size())');
      process.stdout.write(`PEEK ${info} bounds=${JSON.stringify(win.getBounds())}\n`);
      app.exit(0);
    }, 3000);
  }
  win.on('closed', () => app.quit());
  await win.loadFile(path.join(__dirname, 'index.html'), argValue('peek') ? { query: { mute: '1' } } : undefined);
}

if (!selftestDir && !app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.whenReady().then(start).catch((err) => {
    process.stdout.write(`START FAILED ${err && err.stack}\n`);
    app.exit(2);
  });
  app.on('window-all-closed', () => app.quit());
}
