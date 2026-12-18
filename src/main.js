const { app, BrowserWindow, desktopCapturer, screen, ipcMain, session } = require('electron');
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
let liveDesktop = false;
let excludedResolve;
const excluded = new Promise((r) => { excludedResolve = r; });

// The window is see-through so the real desktop shows live beneath the damage. Two Win32 calls make that work:
// a near-opaque layered style, so Chromium apps behind us don't think they are covered and stop painting,
// and capture exclusion, so the desktop stream sees the desktop and not this window.
function win32() {
  const koffi = require('koffi');
  const u = koffi.load('user32.dll');
  return {
    koffi,
    getLong: u.func('intptr_t __stdcall GetWindowLongPtrW(void *h, int i)'),
    setLong: u.func('intptr_t __stdcall SetWindowLongPtrW(void *h, int i, intptr_t v)'),
    setLayered: u.func('bool __stdcall SetLayeredWindowAttributes(void *h, uint32_t key, uint8_t alpha, uint32_t flags)'),
    setAffinity: u.func('bool __stdcall SetWindowDisplayAffinity(void *h, uint32_t affinity)'),
  };
}
function makeLayered(w) {
  const api = win32();
  const h = api.koffi.decode(w.getNativeWindowHandle(), 'void *');
  const GWL_EXSTYLE = -20, WS_EX_LAYERED = 0x80000, LWA_ALPHA = 2;
  api.setLong(h, GWL_EXSTYLE, Number(api.getLong(h, GWL_EXSTYLE)) | WS_EX_LAYERED);
  return api.setLayered(h, 0, 254, LWA_ALPHA);
}
function excludeFromCapture(w) {
  const api = win32();
  const h = api.koffi.decode(w.getNativeWindowHandle(), 'void *');
  return api.setAffinity(h, 0x11);
}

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
  live: liveDesktop,
}));

ipcMain.handle('capture-excluded', () => excluded);

ipcMain.handle('sfx', () => {
  const dir = path.join(__dirname, 'sfx');
  const manifest = JSON.parse(fs.readFileSync(path.join(dir, 'manifest.json'), 'utf8'));
  const files = {};
  for (const list of Object.values(manifest)) for (const f of list) files[f] = fs.readFileSync(path.join(dir, f));
  return { manifest, files };
});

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
    const [bw, bh] = (argValue('size') || '1920x1080').split('x').map(Number);
    win = new BrowserWindow({
      width: bw,
      height: bh,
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
    const query = { selftest: '1' };
    if (args.includes('--bench')) query.bench = '1';
    if (args.includes('--livesim')) query.livesim = '1';
    await win.loadFile(path.join(__dirname, 'index.html'), { query });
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
    transparent: !args.includes('--snapshot'),
    backgroundColor: '#00000000',
    hasShadow: false,
    title: 'Wreckspace',
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      backgroundThrottling: false,
    },
  });
  win.setAlwaysOnTop(true, 'screen-saver');
  win.setMenu(null);
  if (!args.includes('--snapshot')) {
    try {
      liveDesktop = makeLayered(win);
    } catch (e) {
      process.stdout.write(`live desktop off: ${e.message}\n`);
    }
  }
  session.defaultSession.setDisplayMediaRequestHandler(async (_req, cb) => {
    try {
      const sources = await desktopCapturer.getSources({ types: ['screen'] });
      cb({ video: sources.find((s) => s.display_id === String(d.id)) || sources[0] });
    } catch (_) {
      cb({});
    }
  });
  win.once('ready-to-show', () => {
    win.setBounds(d.bounds);
    win.show();
    win.setKiosk(true);
    win.focus();
    if (liveDesktop && !args.includes('--noexclude')) {
      setTimeout(() => {
        let ok = false;
        try {
          ok = excludeFromCapture(win);
          if (!ok) process.stdout.write('capture exclusion refused\n');
        } catch (e) {
          process.stdout.write(`capture exclusion failed: ${e.message}\n`);
        }
        excludedResolve(ok);
      }, 200);
    } else {
      excludedResolve(args.includes('--noexclude'));
    }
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
      const info = await win.webContents.executeJavaScript('JSON.stringify([window.Wreck.size(), window.Wreck.live(), window.Wreck.streamProbe()])');
      let hit = 'n/a';
      try {
        const api = win32();
        const u32 = api.koffi.load('user32.dll');
        const wfp0 = u32.func('void * __stdcall WindowFromPoint(int64_t pt)');
        const anc = u32.func('void * __stdcall GetAncestor(void *h, uint32_t f)');
        const wfp = (pt) => anc(wfp0(pt), 2);
        const mine = api.koffi.address(api.koffi.decode(win.getNativeWindowHandle(), 'void *'));
        const at = (x, y) => (api.koffi.address(wfp(BigInt(x) | (BigInt(y) << 32n))) === mine ? 'Y' : 'n');
        hit = `empty=${at(cx + 400, cy - 300)} damaged=${at(cx, cy)} dock=${at(cx, d.bounds.height - 30)}`;
      } catch (e) { hit = `err ${e.message}`; }
      if (args.includes('--noexclude')) {
        const sz = { width: Math.round(d.size.width * d.scaleFactor), height: Math.round(d.size.height * d.scaleFactor) };
        const srcs = await desktopCapturer.getSources({ types: ['screen'], thumbnailSize: sz });
        const s0 = srcs.find((s) => s.display_id === String(d.id)) || srcs[0];
        fs.writeFileSync(path.join(peekDir, 'screen.png'), s0.thumbnail.toPNG());
      }
      process.stdout.write(`PEEK ${info} bounds=${JSON.stringify(win.getBounds())} clickHitsWindow=${hit}\n`);
      app.exit(0);
    }, 3000);
  }
  win.on('closed', () => app.quit());
  await win.loadFile(path.join(__dirname, 'index.html'), args.includes('--bench') ? { query: { mute: '1', bench: '1' } } : argValue('peek') ? { query: { mute: '1' } } : undefined);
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
