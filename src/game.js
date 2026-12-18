(() => {
  'use strict';

  const TAU = Math.PI * 2;
  const rnd = (a, b) => a + Math.random() * (b - a);
  const rint = (a, b) => Math.floor(rnd(a, b + 1));
  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
  const gauss = () => (Math.random() + Math.random() + Math.random() - 1.5) / 1.5;

  const view = document.getElementById('view');
  let vctx = null;
  const dockEl = document.getElementById('dock');
  const labelEl = document.getElementById('label');
  const hintEl = document.getElementById('hint');
  const toastEl = document.getElementById('toast');
  const dockShowEl = document.getElementById('dockShow');

  let W = 0, H = 0, K = 1, SX = 1;
  let substrate, base, bctx, rubble, rctx, gore, gctx, original;
  // Live mode: the window is see-through and the real desktop shows under it. base holds only
  // damage, pit holds the circuit board inside holes, and pixels come from a capture stream.
  let live = false, liveSim = false, pit = null, pctx = null, pitPat = null, deskVideo = null, desk = null, deskAt = -1;
  const atop = () => (live ? 'source-over' : 'source-atop');
  function deskSource() {
    if (liveSim || !deskVideo || deskVideo.readyState < 2 || !deskVideo.videoWidth) return original;
    if (deskVideo.videoWidth === W && deskVideo.videoHeight === H) return deskVideo;
    if (deskAt !== now) {
      desk.getContext('2d').drawImage(deskVideo, 0, 0, W, H);
      deskAt = now;
    }
    return desk;
  }
  function chunkSources(all) {
    if (!live) return all ? [base, rubble] : [base];
    const src = [deskSource(), base, [pit, 'destination-out']];
    if (all) src.push(rubble);
    return src;
  }
  let people = null;
  let solid = null;
  let ledges = [];
  let sampler = null;
  let now = 0;
  let trauma = 0;
  let selftest = false;

  const mouse = { x: -999, y: -999, down: false, button: 0, inside: false, lx: 0, ly: 0, vx: 0, vy: 0 };
  const particles = [];
  const debris = [];
  const shells = [];
  const embers = [];
  const trails = [];
  const termites = [];
  const charges = [];
  const drips = [];
  const fires = [];
  const rings = [];
  const pending = [];
  const flash = { a: 0 };
  let fade = null;

  function makeCanvas(w, h) {
    const c = document.createElement('canvas');
    c.width = Math.max(1, Math.ceil(w));
    c.height = Math.max(1, Math.ceil(h));
    return c;
  }

  const prof = { on: false, rows: [], cur: null, t: 0 };
  function pmark(name) {
    if (!prof.on) return;
    const n = performance.now();
    prof.cur[name] = (prof.cur[name] || 0) + n - prof.t;
    prof.t = n;
  }

  function later(sec, fn) {
    pending.push({ at: now + sec, fn });
  }

  // ---------- sprites ----------
  const SPR = {};
  function glowSprite(r, g, b, px = 128, mid = 0.35) {
    const c = makeCanvas(px, px);
    const x = c.getContext('2d');
    const gr = x.createRadialGradient(px / 2, px / 2, 0, px / 2, px / 2, px / 2);
    gr.addColorStop(0, `rgba(${r},${g},${b},1)`);
    gr.addColorStop(mid, `rgba(${r},${g},${b},0.42)`);
    gr.addColorStop(1, `rgba(${r},${g},${b},0)`);
    x.fillStyle = gr;
    x.fillRect(0, 0, px, px);
    return c;
  }
  function buildSprites() {
    SPR.white = glowSprite(255, 250, 240);
    SPR.yellow = glowSprite(255, 214, 110);
    SPR.orange = glowSprite(255, 128, 30);
    SPR.red = glowSprite(215, 45, 12);
    SPR.laser = glowSprite(255, 40, 40);
    SPR.smoke = glowSprite(46, 44, 42, 128, 0.5);
    SPR.dust = glowSprite(175, 168, 158, 128, 0.5);
    const s = makeCanvas(16, 6);
    const x = s.getContext('2d');
    const g = x.createLinearGradient(0, 0, 0, 6);
    g.addColorStop(0, '#f6dc8a');
    g.addColorStop(0.45, '#c8932f');
    g.addColorStop(1, '#6b4612');
    x.fillStyle = g;
    x.fillRect(0, 0, 13, 6);
    x.fillStyle = '#8a5c1a';
    x.fillRect(13, 0.5, 3, 5);
    x.fillStyle = 'rgba(0,0,0,.35)';
    x.fillRect(11.5, 0, 1, 6);
    SPR.shell = s;
  }
  function sprite(ctx, img, x, y, size, alpha) {
    if (alpha <= 0.003) return;
    ctx.globalAlpha = alpha;
    ctx.drawImage(img, x - size / 2, y - size / 2, size, size);
  }

  // ---------- setup ----------
  function fakeDesktop(w, h) {
    const c = makeCanvas(w, h);
    const g = c.getContext('2d');
    const k = h / 1080;
    const sky = g.createLinearGradient(0, 0, 0, h);
    sky.addColorStop(0, '#16233f');
    sky.addColorStop(0.45, '#3d5f8e');
    sky.addColorStop(0.75, '#e0915f');
    sky.addColorStop(1, '#f2c27a');
    g.fillStyle = sky;
    g.fillRect(0, 0, w, h);
    for (let i = 0; i < 26; i++) {
      g.globalAlpha = rnd(0.04, 0.14);
      g.fillStyle = '#ffffff';
      g.beginPath();
      g.arc(rnd(0, w), rnd(0, h * 0.6), rnd(20, 120) * k, 0, TAU);
      g.fill();
    }
    g.globalAlpha = 1;
    const ridge = (y0, amp, col) => {
      g.fillStyle = col;
      g.beginPath();
      g.moveTo(0, h);
      for (let x = 0; x <= w; x += 40 * k) g.lineTo(x, y0 + Math.sin(x / (230 * k)) * amp + Math.sin(x / (71 * k)) * amp * 0.3);
      g.lineTo(w, h);
      g.fill();
    };
    ridge(h * 0.72, 40 * k, '#3a3550');
    ridge(h * 0.8, 30 * k, '#262238');
    const icons = [['#f5c542', 'Projects'], ['#4a8af4', 'Report.docx'], ['#2eb67d', 'Budget.xlsx'], ['#e0464e', 'Slides'], ['#9b59d0', 'Music'], ['#8a8f98', 'Recycle Bin']];
    g.font = `${13 * k}px Segoe UI, sans-serif`;
    g.textAlign = 'center';
    icons.forEach(([col, name], i) => {
      const x = 46 * k, y = 34 * k + i * 104 * k;
      g.fillStyle = 'rgba(0,0,0,.25)';
      g.fillRect(x - 22 * k + 2, y + 2, 48 * k, 48 * k);
      g.fillStyle = col;
      g.beginPath();
      g.roundRect(x - 22 * k, y, 48 * k, 48 * k, 9 * k);
      g.fill();
      g.fillStyle = 'rgba(255,255,255,.35)';
      g.fillRect(x - 12 * k, y + 14 * k, 28 * k, 4 * k);
      g.fillRect(x - 12 * k, y + 24 * k, 20 * k, 4 * k);
      g.fillStyle = '#fff';
      g.shadowColor = 'rgba(0,0,0,.8)';
      g.shadowBlur = 3;
      g.fillText(name, x + 2 * k, y + 68 * k);
      g.shadowBlur = 0;
    });
    const wx = w * 0.27, wy = h * 0.12, ww = w * 0.44, wh = h * 0.58;
    g.shadowColor = 'rgba(0,0,0,.45)';
    g.shadowBlur = 40 * k;
    g.shadowOffsetY = 12 * k;
    g.fillStyle = '#fbfbfc';
    g.beginPath();
    g.roundRect(wx, wy, ww, wh, 10 * k);
    g.fill();
    g.shadowColor = 'transparent';
    g.fillStyle = '#eef0f3';
    g.fillRect(wx, wy + 10 * k, ww, 34 * k);
    g.beginPath();
    g.roundRect(wx, wy, ww, 44 * k, [10 * k, 10 * k, 0, 0]);
    g.fill();
    g.fillStyle = '#333';
    g.textAlign = 'left';
    g.font = `${13 * k}px Segoe UI, sans-serif`;
    g.fillText('Quarterly plan - Notes', wx + 18 * k, wy + 27 * k);
    ['#999', '#999', '#e81123'].forEach((col, i) => {
      g.strokeStyle = col;
      g.lineWidth = 1.2 * k;
      const bx = wx + ww - (i === 2 ? 26 : i === 1 ? 72 : 118) * k;
      g.strokeRect(bx, wy + 17 * k, 10 * k, 10 * k);
    });
    g.fillStyle = '#f3f4f6';
    g.fillRect(wx, wy + 44 * k, ww * 0.24, wh - 44 * k);
    g.fillStyle = '#555';
    for (let i = 0; i < 8; i++) g.fillRect(wx + 18 * k, wy + 70 * k + i * 30 * k, ww * 0.15 * rnd(0.6, 1), 7 * k);
    g.fillStyle = '#1f1f1f';
    g.font = `bold ${28 * k}px Segoe UI, sans-serif`;
    g.fillText('Quarterly plan', wx + ww * 0.28, wy + 92 * k);
    g.font = `${15 * k}px Segoe UI, sans-serif`;
    const lines = ['Ship the new onboarding flow by the end of the month.', 'Fix the printer. Again. Nobody knows why it hates us.', 'Budget review on Thursday, bring snacks.', 'Migrate the old reports into the shared drive.', 'Remember: never trust a spreadsheet named FINAL_v7.'];
    lines.forEach((t, i) => g.fillText(t, wx + ww * 0.28, wy + 140 * k + i * 34 * k));
    g.fillStyle = '#4a8af4';
    for (let i = 0; i < 7; i++) {
      const bh = rnd(30, 140) * k;
      g.fillRect(wx + ww * 0.3 + i * 52 * k, wy + wh - 40 * k - bh, 34 * k, bh);
    }
    const tx = w * 0.6, ty = h * 0.5, tw = w * 0.3, th = h * 0.32;
    g.shadowColor = 'rgba(0,0,0,.5)';
    g.shadowBlur = 30 * k;
    g.fillStyle = '#0d1117';
    g.beginPath();
    g.roundRect(tx, ty, tw, th, 9 * k);
    g.fill();
    g.shadowColor = 'transparent';
    g.fillStyle = '#7ee787';
    g.font = `${14 * k}px Consolas, monospace`;
    ['$ npm run build', '  compiled 214 modules', '$ git status', '  nothing to commit', '$ coffee --refill', '  error: mug not found', '$ _'].forEach((t, i) => g.fillText(t, tx + 18 * k, ty + 36 * k + i * 24 * k));
    g.fillStyle = 'rgba(28,30,36,.92)';
    g.fillRect(0, h - 48 * k, w, 48 * k);
    for (let i = 0; i < 7; i++) {
      g.fillStyle = ['#4a8af4', '#f5c542', '#2eb67d', '#e0464e', '#9b59d0', '#e6e6e6', '#ff8c42'][i];
      g.beginPath();
      g.roundRect(w / 2 - 190 * k + i * 56 * k, h - 38 * k, 28 * k, 28 * k, 6 * k);
      g.fill();
    }
    g.fillStyle = '#eee';
    g.textAlign = 'right';
    g.font = `${12 * k}px Segoe UI, sans-serif`;
    g.fillText('4:20 PM', w - 18 * k, h - 28 * k);
    g.fillText('18/12/2026', w - 18 * k, h - 12 * k);
    return c;
  }

  function buildSubstrate() {
    substrate = makeCanvas(W, H);
    const g = substrate.getContext('2d');
    const bg = g.createRadialGradient(W / 2, H / 2, 0, W / 2, H / 2, Math.hypot(W, H) / 2);
    bg.addColorStop(0, '#11151c');
    bg.addColorStop(1, '#040507');
    g.fillStyle = bg;
    g.fillRect(0, 0, W, H);
    const step = 36 * K;
    g.strokeStyle = 'rgba(70,110,130,0.07)';
    g.lineWidth = 1;
    g.beginPath();
    for (let x = 0; x < W; x += step) { g.moveTo(x + 0.5, 0); g.lineTo(x + 0.5, H); }
    for (let y = 0; y < H; y += step) { g.moveTo(0, y + 0.5); g.lineTo(W, y + 0.5); }
    g.stroke();
    g.lineCap = 'round';
    g.lineJoin = 'round';
    for (let i = 0; i < Math.round(160 * (W * H) / (1920 * 1080)); i++) {
      let x = Math.round(rnd(0, W) / step) * step, y = Math.round(rnd(0, H) / step) * step;
      const col = Math.random() < 0.8 ? '60,170,150' : '200,150,60';
      g.strokeStyle = `rgba(${col},${rnd(0.1, 0.22)})`;
      g.lineWidth = rnd(1.2, 2.6) * K;
      g.beginPath();
      g.moveTo(x, y);
      let dir = rint(0, 7);
      for (let s = 0; s < rint(2, 6); s++) {
        const len = step * rint(1, 4);
        const a = (dir * Math.PI) / 4;
        x += Math.round(Math.cos(a)) * len;
        y += Math.round(Math.sin(a)) * len;
        g.lineTo(x, y);
        dir = (dir + (Math.random() < 0.5 ? 1 : -1) + 8) % 8;
      }
      g.stroke();
      g.fillStyle = `rgba(${col},0.35)`;
      g.beginPath();
      g.arc(x, y, 3 * K, 0, TAU);
      g.fill();
    }
    for (let i = 0; i < 40; i++) {
      const x = rnd(0, W), y = rnd(0, H), w = rnd(40, 120) * K, h = rnd(30, 80) * K;
      g.fillStyle = 'rgba(14,18,24,0.9)';
      g.strokeStyle = 'rgba(90,110,120,0.18)';
      g.lineWidth = K;
      g.fillRect(x, y, w, h);
      g.strokeRect(x, y, w, h);
      g.fillStyle = 'rgba(120,140,150,0.18)';
      for (let p = 0; p < w / (8 * K); p++) {
        g.fillRect(x + 3 * K + p * 8 * K, y - 4 * K, 3 * K, 4 * K);
        g.fillRect(x + 3 * K + p * 8 * K, y + h, 3 * K, 4 * K);
      }
    }
    for (let i = 0; i < 30; i++) sprite(g, Math.random() < 0.5 ? SPR.orange : SPR.laser, rnd(0, W), rnd(0, H), rnd(6, 14) * K, 0.5);
    g.globalAlpha = 1;
  }

  function buildSampler() {
    const sw = Math.max(1, Math.round(W / 8)), sh = Math.max(1, Math.round(H / 8));
    const c = makeCanvas(sw, sh);
    const g = c.getContext('2d', { willReadFrequently: true });
    g.drawImage(original, 0, 0, sw, sh);
    sampler = { w: sw, h: sh, d: g.getImageData(0, 0, sw, sh).data };
  }
  function sampleRGB(x, y) {
    const sx = clamp(Math.floor(x / 8), 0, sampler.w - 1), sy = clamp(Math.floor(y / 8), 0, sampler.h - 1);
    const i = (sy * sampler.w + sx) * 4;
    return [sampler.d[i], sampler.d[i + 1], sampler.d[i + 2]];
  }
  function sampleColor(x, y, shade = 1) {
    const [r, g, b] = sampleRGB(x, y);
    return `rgb(${(r * shade) | 0},${(g * shade) | 0},${(b * shade) | 0})`;
  }

  // ---------- grids ----------
  function grid(cell) {
    const gw = Math.ceil(W / cell), gh = Math.ceil(H / cell);
    return { cell, gw, gh, v: new Float32Array(gw * gh) };
  }
  function gidx(g, x, y) {
    const cx = Math.floor(x / g.cell), cy = Math.floor(y / g.cell);
    if (cx < 0 || cy < 0 || cx >= g.gw || cy >= g.gh) return -1;
    return cy * g.gw + cx;
  }
  let heat, paint, eaten;

  // ---------- damage primitives ----------
  function markCircle(x, y, r) {
    const c = solid.cell;
    const x0 = Math.max(0, Math.floor((x - r) / c)), x1 = Math.min(solid.gw - 1, Math.floor((x + r) / c));
    const y0 = Math.max(0, Math.floor((y - r) / c)), y1 = Math.min(solid.gh - 1, Math.floor((y + r) / c));
    for (let gy = y0; gy <= y1; gy++) {
      for (let gx = x0; gx <= x1; gx++) {
        if (Math.hypot((gx + 0.5) * c - x, (gy + 0.5) * c - y) <= r) solid.v[gy * solid.gw + gx] = 0;
      }
    }
  }
  function inPoly(px, py, pts) {
    let inside = false;
    for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
      const [xi, yi] = pts[i], [xj, yj] = pts[j];
      if ((yi > py) !== (yj > py) && px < ((xj - xi) * (py - yi)) / (yj - yi) + xi) inside = !inside;
    }
    return inside;
  }
  function markPoly(pts) {
    const c = solid.cell;
    let minx = Infinity, miny = Infinity, maxx = -Infinity, maxy = -Infinity;
    for (const [x, y] of pts) { minx = Math.min(minx, x); miny = Math.min(miny, y); maxx = Math.max(maxx, x); maxy = Math.max(maxy, y); }
    const x0 = Math.max(0, Math.floor(minx / c)), x1 = Math.min(solid.gw - 1, Math.floor(maxx / c));
    const y0 = Math.max(0, Math.floor(miny / c)), y1 = Math.min(solid.gh - 1, Math.floor(maxy / c));
    for (let gy = y0; gy <= y1; gy++) {
      for (let gx = x0; gx <= x1; gx++) {
        if (inPoly((gx + 0.5) * c, (gy + 0.5) * c, pts)) solid.v[gy * solid.gw + gx] = 0;
      }
    }
  }
  function isSolid(x, y) {
    const i = gidx(solid, x, y);
    return i >= 0 && solid.v[i] > 0;
  }

  function cutCircle(x, y, r) {
    markCircle(x, y, r);
    bctx.globalCompositeOperation = 'destination-out';
    bctx.fillStyle = '#000';
    bctx.beginPath();
    bctx.arc(x, y, r, 0, TAU);
    bctx.fill();
    bctx.globalCompositeOperation = 'source-over';
    if (pctx) {
      pctx.fillStyle = pitPat;
      pctx.beginPath();
      pctx.arc(x, y, r, 0, TAU);
      pctx.fill();
    }
  }

  function irregular(x, y, r, n, jit) {
    const pts = [];
    const off = rnd(0, TAU);
    for (let i = 0; i < n; i++) {
      const a = off + (i / n) * TAU + rnd(-0.3, 0.3) * (TAU / n);
      const rr = r * rnd(1 - jit, 1 + jit * 0.6);
      pts.push([x + Math.cos(a) * rr, y + Math.sin(a) * rr]);
    }
    return pts;
  }
  function polyPath(ctx, pts) {
    ctx.beginPath();
    ctx.moveTo(pts[0][0], pts[0][1]);
    for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i][0], pts[i][1]);
    ctx.closePath();
  }
  function cutPoly(pts) {
    markPoly(pts);
    bctx.globalCompositeOperation = 'destination-out';
    bctx.fillStyle = '#000';
    polyPath(bctx, pts);
    bctx.fill();
    bctx.globalCompositeOperation = 'source-over';
    if (pctx) {
      pctx.fillStyle = pitPat;
      polyPath(pctx, pts);
      pctx.fill();
    }
  }
  function stain(x, y, r, rgb, a) {
    bctx.globalCompositeOperation = atop();
    const g = bctx.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, `rgba(${rgb},${a})`);
    g.addColorStop(0.55, `rgba(${rgb},${a * 0.55})`);
    g.addColorStop(1, `rgba(${rgb},0)`);
    bctx.fillStyle = g;
    bctx.fillRect(x - r, y - r, r * 2, r * 2);
    bctx.globalCompositeOperation = 'source-over';
  }

  function strokeCrack(ctx, pts, w) {
    for (let pass = 0; pass < 2; pass++) {
      const dark = pass === 0;
      ctx.strokeStyle = dark ? 'rgba(0,0,0,0.5)' : 'rgba(255,255,255,0.72)';
      const o = dark ? 0.8 * K : 0;
      for (let i = 1; i < pts.length; i++) {
        const f = i / pts.length;
        ctx.lineWidth = Math.max(0.5, w * (1 - f * 0.75) * (dark ? 1.6 : 0.8));
        ctx.beginPath();
        ctx.moveTo(pts[i - 1][0] + o, pts[i - 1][1] + o);
        ctx.lineTo(pts[i][0] + o, pts[i][1] + o);
        ctx.stroke();
      }
    }
  }

  function cracks(x, y, R, rays, ctx = bctx) {
    ctx.save();
    ctx.globalCompositeOperation = ctx === bctx ? atop() : 'source-atop';
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    const n = rays || rint(8, 13);
    const start = rnd(0, TAU);
    const lines = [];
    for (let i = 0; i < n; i++) {
      let a = start + (i / n) * TAU + rnd(-0.3, 0.3) * (TAU / n);
      const len = R * rnd(0.5, 1.15);
      const seg = rint(6, 10);
      let px = x, py = y;
      const pts = [[px, py]];
      for (let s = 1; s <= seg; s++) {
        a += rnd(-0.2, 0.2);
        const step = (len / seg) * rnd(0.7, 1.3);
        px += Math.cos(a) * step;
        py += Math.sin(a) * step;
        pts.push([px, py]);
        if (s > 1 && s < seg - 1 && Math.random() < 0.22) {
          let ba = a + (Math.random() < 0.5 ? 1 : -1) * rnd(0.35, 0.8);
          let bx = px, by = py;
          const bp = [[bx, by]];
          const bl = len * rnd(0.12, 0.35);
          for (let b = 1; b <= 4; b++) {
            ba += rnd(-0.25, 0.25);
            bx += (Math.cos(ba) * bl) / 4;
            by += (Math.sin(ba) * bl) / 4;
            bp.push([bx, by]);
          }
          strokeCrack(ctx, bp, 0.8 * K);
        }
      }
      lines.push(pts);
      strokeCrack(ctx, pts, 1.3 * K);
    }
    const ringsAt = R > 60 * K ? [0.28, 0.52, 0.78] : [0.35, 0.7];
    for (const f of ringsAt) {
      for (let i = 0; i < n; i++) {
        if (Math.random() < 0.3) continue;
        const A = lines[i], B = lines[(i + 1) % n];
        const pa = A[Math.min(A.length - 1, Math.round(f * (A.length - 1)))];
        const pb = B[Math.min(B.length - 1, Math.round(f * (B.length - 1)))];
        const mx = (pa[0] + pb[0]) / 2 + rnd(-4, 4) * K, my = (pa[1] + pb[1]) / 2 + rnd(-4, 4) * K;
        strokeCrack(ctx, [pa, [mx, my], pb], 0.7 * K);
      }
    }
    const g = ctx.createRadialGradient(x, y, 0, x, y, R * 0.1);
    g.addColorStop(0, 'rgba(255,255,255,0.55)');
    g.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = g;
    ctx.fillRect(x - R * 0.1, y - R * 0.1, R * 0.2, R * 0.2);
    ctx.strokeStyle = 'rgba(255,255,255,0.5)';
    ctx.lineWidth = 0.6 * K;
    for (let i = 0; i < 16; i++) {
      const a = rnd(0, TAU), r0 = rnd(0, R * 0.05), r1 = r0 + rnd(2, 8) * K;
      ctx.beginPath();
      ctx.moveTo(x + Math.cos(a) * r0, y + Math.sin(a) * r0);
      ctx.lineTo(x + Math.cos(a + rnd(-0.4, 0.4)) * r1, y + Math.sin(a + rnd(-0.4, 0.4)) * r1);
      ctx.stroke();
    }
    ctx.restore();
  }

  function bulletHole(x, y) {
    const r = rnd(6, 8) * K;
    bctx.save();
    bctx.globalCompositeOperation = atop();
    const g = bctx.createRadialGradient(x, y, 0, x, y, r * 2.2);
    g.addColorStop(0, 'rgba(0,0,0,0.95)');
    g.addColorStop(0.3, 'rgba(12,12,12,0.75)');
    g.addColorStop(0.55, 'rgba(40,36,32,0.28)');
    g.addColorStop(1, 'rgba(0,0,0,0)');
    bctx.fillStyle = g;
    bctx.fillRect(x - r * 2.2, y - r * 2.2, r * 4.4, r * 4.4);
    bctx.lineCap = 'round';
    for (let i = 0; i < rint(5, 8); i++) {
      const a = rnd(0, TAU);
      const r1 = r * rnd(1.5, 3.4);
      const pts = [[x + Math.cos(a) * r * 0.5, y + Math.sin(a) * r * 0.5]];
      const b = a + rnd(-0.25, 0.25);
      pts.push([x + Math.cos(b) * r1 * 0.6, y + Math.sin(b) * r1 * 0.6]);
      pts.push([x + Math.cos(b + rnd(-0.2, 0.2)) * r1, y + Math.sin(b + rnd(-0.2, 0.2)) * r1]);
      strokeCrack(bctx, pts, 0.7 * K);
    }
    bctx.strokeStyle = 'rgba(255,255,255,0.32)';
    bctx.lineWidth = 1.1 * K;
    bctx.beginPath();
    bctx.arc(x, y, r * 0.75, 0.1 * Math.PI, 0.65 * Math.PI);
    bctx.stroke();
    bctx.restore();
    cutPoly(irregular(x, y, r * 0.42, 9, 0.35));
  }

  function char(x, y, r) {
    stain(x, y, r * 1.9, '18,8,2', 0.75);
  }

  // ---------- chunks (debris) ----------
  function polyCentroid(pts) {
    let a = 0, cx = 0, cy = 0;
    for (let i = 0; i < pts.length; i++) {
      const [x0, y0] = pts[i], [x1, y1] = pts[(i + 1) % pts.length];
      const c = x0 * y1 - x1 * y0;
      a += c;
      cx += (x0 + x1) * c;
      cy += (y0 + y1) * c;
    }
    if (Math.abs(a) < 1e-6) {
      const n = pts.length;
      return [pts.reduce((s, p) => s + p[0], 0) / n, pts.reduce((s, p) => s + p[1], 0) / n, 0];
    }
    a *= 0.5;
    return [cx / (6 * a), cy / (6 * a), Math.abs(a)];
  }

  function makeChunk(pts, sources, edge = true) {
    let minx = Infinity, miny = Infinity, maxx = -Infinity, maxy = -Infinity;
    for (const [x, y] of pts) {
      minx = Math.min(minx, x); miny = Math.min(miny, y);
      maxx = Math.max(maxx, x); maxy = Math.max(maxy, y);
    }
    minx = Math.floor(minx) - 2; miny = Math.floor(miny) - 2;
    const cv = makeCanvas(maxx - minx + 4, maxy - miny + 4);
    const c = cv.getContext('2d');
    c.translate(-minx, -miny);
    polyPath(c, pts);
    c.save();
    c.clip();
    const sx0 = Math.max(0, minx), sy0 = Math.max(0, miny);
    const sw = Math.min(W, minx + cv.width) - sx0, sh = Math.min(H, miny + cv.height) - sy0;
    if (sw > 0 && sh > 0) {
      for (const s of sources) {
        const [img, op] = Array.isArray(s) ? s : [s, 'source-over'];
        c.globalCompositeOperation = op;
        c.drawImage(img, sx0, sy0, sw, sh, sx0, sy0, sw, sh);
      }
      c.globalCompositeOperation = 'source-over';
    }
    c.restore();
    if (edge) {
      c.globalCompositeOperation = 'source-atop';
      c.lineJoin = 'round';
      c.strokeStyle = 'rgba(0,0,0,0.45)';
      c.lineWidth = 2.2 * K;
      polyPath(c, pts);
      c.stroke();
      c.strokeStyle = 'rgba(255,255,255,0.28)';
      c.lineWidth = 1 * K;
      c.stroke();
    }
    const [cx, cy, area] = polyCentroid(pts);
    return {
      cv, ox: cx - minx, oy: cy - miny, x: cx, y: cy,
      vx: 0, vy: 0, a: 0, va: 0,
      verts: pts.map(([x, y]) => [x - cx, y - cy]),
      mass: area / (90 * K * 90 * K),
      rest: 0, floor: true, delay: 0, hit: 0, sh: null,
    };
  }

  // Soft drop shadow baked once per chunk, instead of a live shadowBlur every frame.
  function chunkShadow(d) {
    const pad = Math.ceil(14 * K);
    const c = makeCanvas(d.cv.width + pad * 2, d.cv.height + pad * 2);
    const g = c.getContext('2d');
    g.filter = `blur(${Math.round(6 * K)}px)`;
    g.drawImage(d.cv, pad, pad);
    g.filter = 'none';
    g.globalCompositeOperation = 'source-in';
    g.fillStyle = 'rgba(0,0,0,0.5)';
    g.fillRect(0, 0, c.width, c.height);
    d.sh = c;
    d.shPad = pad;
  }

  function bakeChunk(d) {
    rctx.save();
    rctx.translate(d.x, d.y);
    rctx.rotate(d.a);
    rctx.drawImage(d.cv, -d.ox, -d.oy);
    rctx.restore();
  }

  function updateDebris(dt) {
    const G = 2300 * K;
    for (let i = debris.length - 1; i >= 0; i--) {
      const d = debris[i];
      if (d.delay > 0) { d.delay -= dt; continue; }
      d.vy += G * dt;
      d.vx *= 1 - 0.12 * dt;
      d.x += d.vx * dt;
      d.y += d.vy * dt;
      d.a += d.va * dt;
      if (!d.floor) {
        if (d.y - 300 * K > H) debris.splice(i, 1);
        continue;
      }
      const ca = Math.cos(d.a), sa = Math.sin(d.a);
      let maxY = -Infinity, minX = Infinity, maxX = -Infinity;
      const rot = d.verts.map(([vx, vy]) => {
        const rx = vx * ca - vy * sa, ry = vx * sa + vy * ca;
        maxY = Math.max(maxY, ry); minX = Math.min(minX, rx); maxX = Math.max(maxX, rx);
        return [rx, ry];
      });
      if (d.vy > 300 * K) people.crush(d.x, d.y, Math.sqrt(d.mass) * 45 * K, d.vy);
      let grounded = false;
      const floorY = H - 1;
      if (d.y + maxY >= floorY) {
        d.y = floorY - maxY;
        grounded = true;
        if (d.vy > 0) {
          const imp = d.vy;
          d.vy = -d.vy * 0.26;
          d.vx *= 0.72;
          if (imp > 260 * K) {
            Sfx.debris(d.x, d.mass * (imp / (1200 * K)));
            for (let p = 0; p < Math.min(8, 2 + d.mass * 6); p++) {
              particles.push({ t: 'dust', x: d.x + rnd(minX, maxX), y: floorY - rnd(0, 6) * K, vx: rnd(-80, 80) * K, vy: -rnd(20, 90) * K, life: 0, max: rnd(0.6, 1.2), size: rnd(18, 40) * K, g: -20 * K, a: 0.22 });
            }
          }
        }
        let lx = 0, n = 0;
        for (const [rx, ry] of rot) if (ry > maxY - 2.5 * K) { lx += rx; n++; }
        lx /= n || 1;
        d.va += -(lx / K) * 0.55 * dt * 9;
        d.va *= 1 - 7 * dt;
        d.vx *= 1 - 5 * dt;
      }
      if (d.x + minX < 0) { d.x = -minX; d.vx = Math.abs(d.vx) * 0.4; }
      if (d.x + maxX > W) { d.x = W - maxX; d.vx = -Math.abs(d.vx) * 0.4; }
      if (grounded) d.hit += dt;
      if (grounded && Math.abs(d.vx) < 35 * K && Math.abs(d.vy) < 70 * K && Math.abs(d.va) < 0.35) d.rest += dt;
      else d.rest = 0;
      if (d.rest > 0.35 || (d.hit > 1.6 && Math.abs(d.vy) < 150 * K)) {
        bakeChunk(d);
        debris.splice(i, 1);
      }
    }
  }

  function updateShells(dt) {
    const G = 2300 * K;
    const floorY = H - 2 * K;
    for (let i = shells.length - 1; i >= 0; i--) {
      const s = shells[i];
      s.age = (s.age || 0) + dt;
      s.vy += G * dt;
      s.x += s.vx * dt;
      s.y += s.vy * dt;
      s.a += s.va * dt;
      if (s.x < 4 * K || s.x > W - 4 * K) { s.vx = -s.vx * 0.5; s.x = clamp(s.x, 4 * K, W - 4 * K); }
      if (s.y >= floorY) {
        s.y = floorY;
        if (s.vy > 120 * K) Sfx.shell(s.x);
        s.vy = -s.vy * rnd(0.3, 0.45);
        s.vx *= 0.65;
        s.va = s.va * 0.5 + rnd(-6, 6);
        if (Math.abs(s.vy) < 60 * K) {
          s.vy = 0;
          s.va *= 0.8;
          s.a += (Math.round(s.a / Math.PI) * Math.PI - s.a) * 0.3;
          s.vx *= 0.85;
          s.rest += dt;
        }
      }
      if (s.y >= floorY - 1) s.ground = (s.ground || 0) + dt;
      if ((s.rest > 0.25 && Math.abs(s.vx) < 20 * K) || s.ground > 0.6) {
        rctx.save();
        rctx.translate(s.x, s.y - 2.4 * K);
        rctx.rotate(Math.round(s.a / Math.PI) * Math.PI);
        rctx.drawImage(SPR.shell, -7 * K, -2.6 * K, 14 * K, 5.2 * K);
        rctx.restore();
        shells.splice(i, 1);
      }
    }
  }

  // ---------- particles ----------
  function spark(x, y, ang, spread, speed, n, opts = {}) {
    for (let i = 0; i < n; i++) {
      const a = ang + rnd(-spread, spread);
      const v = speed * rnd(0.4, 1.1);
      particles.push({ t: 'spark', x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, life: 0, max: rnd(0.15, 0.45) * (opts.life || 1), g: (opts.g == null ? 1400 : opts.g) * K, w: (opts.w || 1.4) * K });
    }
  }
  function smoke(x, y, n, size = 40, life = 2) {
    for (let i = 0; i < n; i++) {
      particles.push({ t: 'smoke', x: x + rnd(-8, 8) * K, y: y + rnd(-8, 8) * K, vx: rnd(-30, 30) * K, vy: -rnd(30, 90) * K, life: 0, max: rnd(life * 0.6, life * 1.2), size: rnd(size * 0.6, size) * K, g: -15 * K, a: rnd(0.25, 0.45) });
    }
  }
  function shards(x, y, n, power) {
    for (let i = 0; i < n; i++) {
      const a = rnd(-Math.PI, 0);
      const v = rnd(100, 500) * K * power;
      const col = sampleRGB(x, y);
      particles.push({
        t: 'shard', x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 60 * K, life: 0, max: rnd(0.9, 1.6),
        size: rnd(2, 6) * K, rot: rnd(0, TAU), vr: rnd(-14, 14),
        col: `rgba(${Math.min(255, col[0] + 70)},${Math.min(255, col[1] + 80)},${Math.min(255, col[2] + 90)},0.9)`,
        pts: [[rnd(-1, 1), rnd(-1, -0.4)], [rnd(0.5, 1.2), rnd(0.3, 1)], [rnd(-1.2, -0.4), rnd(0.2, 1)]],
      });
    }
  }
  function chips(x, y, ang, spread, n, speed) {
    for (let i = 0; i < n; i++) {
      const a = ang + rnd(-spread, spread);
      const v = speed * rnd(0.4, 1.1);
      particles.push({ t: 'chip', x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, life: 0, max: rnd(0.4, 0.9), size: rnd(1.5, 3.5) * K, col: sampleColor(x + rnd(-6, 6) * K, y + rnd(-6, 6) * K, rnd(0.7, 1)), rot: rnd(0, TAU), vr: rnd(-20, 20) });
    }
  }
  function flame(x, y, vx, vy, size, life) {
    particles.push({ t: 'flame', x, y, vx, vy, life: 0, max: life, size, g: -260 * K });
  }

  function updateParticles(dt) {
    const floorY = H - 1;
    for (let i = particles.length - 1; i >= 0; i--) {
      const p = particles[i];
      p.life += dt;
      if (p.life >= p.max) { particles.splice(i, 1); continue; }
      if (p.t === 'flame') {
        p.vx *= 1 - 2.6 * dt;
        p.vy = p.vy * (1 - 2.6 * dt) + p.g * dt;
        if (!p.smoked && p.life / p.max > 0.6) {
          p.smoked = true;
          if (Math.random() < 0.12) smoke(p.x, p.y, 1, p.size / K * 1.2, 1.8);
        }
      } else if (p.t === 'smoke' || p.t === 'dust') {
        p.vx *= 1 - 0.8 * dt;
        p.vy = p.vy * (1 - 0.8 * dt) + p.g * dt;
      } else {
        p.vy += (p.g != null ? p.g : 1900 * K) * dt;
        if (p.t !== 'spark') p.vx *= 1 - 0.4 * dt;
      }
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      if (p.rot != null) p.rot += p.vr * dt;
      if ((p.t === 'shard' || p.t === 'chip') && p.y > floorY - 1) {
        p.y = floorY - 1;
        if (p.vy > 0) {
          if (p.t === 'shard' && p.vy > 200 * K) Sfx.impact(p.x);
          p.vy = -p.vy * 0.3;
          p.vx *= 0.6;
          p.vr *= 0.4;
        }
      }
      if (p.t === 'spark' && p.y > floorY && p.vy > 0) {
        p.y = floorY;
        p.vy = -p.vy * 0.35;
      }
    }
    if (particles.length > 4000) particles.splice(0, particles.length - 4000);
  }

  function drawParticles(ctx) {
    ctx.globalCompositeOperation = 'source-over';
    for (const p of particles) {
      const f = p.life / p.max;
      if (p.t === 'smoke' || p.t === 'dust') {
        const s = p.size * (1 + f * 1.8);
        sprite(ctx, p.t === 'smoke' ? SPR.smoke : SPR.dust, p.x, p.y, s, p.a * Math.sin(Math.PI * Math.min(1, f * 1.4 + 0.15)));
      } else if (p.t === 'shard' || p.t === 'chip') {
        ctx.globalAlpha = f > 0.75 ? (1 - f) / 0.25 : 1;
        ctx.save();
        ctx.translate(p.x, p.y);
        ctx.rotate(p.rot);
        ctx.fillStyle = p.col;
        if (p.t === 'chip') {
          ctx.fillRect(-p.size / 2, -p.size / 2, p.size, p.size * 0.7);
        } else {
          ctx.beginPath();
          ctx.moveTo(p.pts[0][0] * p.size, p.pts[0][1] * p.size);
          ctx.lineTo(p.pts[1][0] * p.size, p.pts[1][1] * p.size);
          ctx.lineTo(p.pts[2][0] * p.size, p.pts[2][1] * p.size);
          ctx.closePath();
          ctx.fill();
          ctx.strokeStyle = 'rgba(255,255,255,0.7)';
          ctx.lineWidth = 0.6 * K;
          ctx.stroke();
        }
        ctx.restore();
      }
    }
    ctx.globalCompositeOperation = 'lighter';
    for (const p of particles) {
      const f = p.life / p.max;
      if (p.t === 'flame') {
        const s = p.size * (0.6 + f * 1.3);
        const a = f < 0.1 ? f / 0.1 : 1 - (f - 0.1) / 0.9;
        const img = f < 0.18 ? SPR.white : f < 0.38 ? SPR.yellow : f < 0.65 ? SPR.orange : SPR.red;
        sprite(ctx, img, p.x, p.y, s, a * 0.55);
      } else if (p.t === 'spark') {
        ctx.globalAlpha = 1 - f;
        ctx.strokeStyle = f < 0.3 ? '#fff6d8' : f < 0.6 ? '#ffc75a' : '#ff7a2a';
        ctx.lineWidth = p.w;
        ctx.beginPath();
        ctx.moveTo(p.x, p.y);
        ctx.lineTo(p.x - p.vx * 0.022, p.y - p.vy * 0.022);
        ctx.stroke();
      }
    }
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'source-over';
  }

  // ---------- tools ----------
  const SPRAY_COLORS = ['#ff2d55', '#ffd60a', '#30d158', '#0a84ff', '#bf5af2', '#ff9f0a', '#f5f5f7', '#111214'];
  const STAMPS = [
    ['WRECKED', '#cf2027'], ['VOID', '#1d48b6'], ['REJECTED', '#cf2027'], ['TOTAL LOSS', '#1b1b1b'],
    ['NOT MY PROBLEM', '#1d48b6'], ['OUT OF ORDER', '#cf2027'], ['CONDEMNED', '#1b1b1b'], ['FRAGILE?', '#cf2027'],
  ];

  function renderStamp(text, color) {
    const fs = 46 * K;
    const tmp = makeCanvas(10, 10).getContext('2d');
    tmp.font = `900 ${fs}px "Arial Black", "Segoe UI Black", Impact, sans-serif`;
    const tw = tmp.measureText(text).width;
    const pad = 22 * K;
    const w = tw + pad * 2, h = fs + pad * 1.7;
    const c = makeCanvas(w + 8 * K, h + 8 * K);
    const g = c.getContext('2d');
    g.translate(4 * K, 4 * K);
    g.strokeStyle = color;
    g.fillStyle = color;
    g.lineWidth = 5 * K;
    g.beginPath();
    g.roundRect(2.5 * K, 2.5 * K, w - 5 * K, h - 5 * K, 10 * K);
    g.stroke();
    g.lineWidth = 1.8 * K;
    g.beginPath();
    g.roundRect(9 * K, 9 * K, w - 18 * K, h - 18 * K, 6 * K);
    g.stroke();
    g.font = tmp.font;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText(text, w / 2, h / 2 + 2 * K);
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.globalCompositeOperation = 'destination-out';
    for (let i = 0; i < 900; i++) {
      g.globalAlpha = rnd(0.3, 1);
      g.beginPath();
      g.arc(rnd(0, c.width), rnd(0, c.height), rnd(0.4, 1.8) * K, 0, TAU);
      g.fill();
    }
    const side = Math.random() < 0.5;
    const lg = g.createLinearGradient(side ? 0 : c.width, 0, side ? c.width : 0, 0);
    lg.addColorStop(0, 'rgba(0,0,0,0.55)');
    lg.addColorStop(0.5, 'rgba(0,0,0,0)');
    lg.addColorStop(1, 'rgba(0,0,0,0.1)');
    g.globalAlpha = 1;
    g.fillStyle = lg;
    g.fillRect(0, 0, c.width, c.height);
    return c;
  }

  function nextStamp() {
    const [t, c] = STAMPS[rint(0, STAMPS.length - 1)];
    return { cv: renderStamp(t, c), rot: rnd(-0.24, 0.24) };
  }

  function explodeAt(x, y, scale = 1) {
    const R = 95 * K * rnd(0.85, 1.15) * scale;
    stain(x, y, R * 2.1, '16,8,2', 0.8);
    cracks(x, y, R * 2.7, rint(12, 16));
    const n = rint(9, 12);
    const off = rnd(0, TAU);
    const outer = [], inner = [];
    for (let i = 0; i < n; i++) {
      const a = off + (i / n) * TAU + rnd(-0.25, 0.25) * (TAU / n);
      const ro = R * rnd(0.78, 1.15), ri = R * rnd(0.32, 0.5);
      outer.push([x + Math.cos(a) * ro, y + Math.sin(a) * ro]);
      inner.push([x + Math.cos(a) * ri, y + Math.sin(a) * ri]);
    }
    const pieces = [];
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n;
      const mo = [(outer[i][0] + outer[j][0]) / 2 + rnd(-6, 6) * K, (outer[i][1] + outer[j][1]) / 2 + rnd(-6, 6) * K];
      if (Math.random() < 0.5) {
        const mi = [(inner[i][0] + outer[i][0]) / 2, (inner[i][1] + outer[i][1]) / 2];
        const mj = [(inner[j][0] + outer[j][0]) / 2, (inner[j][1] + outer[j][1]) / 2];
        pieces.push([inner[i], mi, mj, inner[j]]);
        pieces.push([mi, outer[i], mo, outer[j], mj]);
      } else {
        pieces.push([inner[i], outer[i], mo, outer[j], inner[j]]);
      }
    }
    const cuts = rint(3, 4);
    for (let c = 0; c < cuts; c++) {
      const i0 = Math.floor((c / cuts) * n), i1 = Math.floor(((c + 1) / cuts) * n);
      const poly = [[x + rnd(-5, 5) * K, y + rnd(-5, 5) * K]];
      for (let i = i0; i <= i1; i++) poly.push(inner[i % n]);
      pieces.push(poly);
    }
    for (const poly of pieces) {
      const d = makeChunk(poly, chunkSources(false));
      const dx = d.x - x, dy = d.y - y;
      const len = Math.hypot(dx, dy) || 1;
      const sp = rnd(500, 1250) * K * scale;
      d.vx = (dx / len) * sp;
      d.vy = (dy / len) * sp - rnd(250, 650) * K;
      d.va = rnd(-9, 9);
      debris.push(d);
    }
    cutPoly(outer);
    bctx.save();
    bctx.globalCompositeOperation = atop();
    bctx.lineJoin = 'round';
    bctx.strokeStyle = 'rgba(10,4,0,0.8)';
    bctx.lineWidth = 9 * K;
    polyPath(bctx, outer);
    bctx.stroke();
    bctx.restore();
    for (let i = 0; i < n; i++) {
      const p = outer[i];
      embers.push({ x: p[0], y: p[1], r: rnd(10, 22) * K, t: 0, max: rnd(2, 4.5) });
      fires.push({ x: p[0], y: p[1], life: 0, max: rnd(1, 2.6) });
    }
    for (let i = 0; i < 70; i++) {
      const a = rnd(0, TAU), v = rnd(60, 520) * K * scale;
      flame(x + rnd(-20, 20) * K, y + rnd(-20, 20) * K, Math.cos(a) * v, Math.sin(a) * v - 120 * K, rnd(50, 110) * K * scale, rnd(0.35, 0.9));
    }
    spark(x, y, 0, Math.PI, 1900 * K, 90, { life: 1.6, w: 1.8 });
    chips(x, y, -Math.PI / 2, Math.PI, 70, 1100 * K);
    smoke(x, y, 34, 130 * scale, 3.4);
    rings.push({ x, y, t: 0, max: 0.4, r: 460 * K * scale });
    flash.a = Math.min(0.6, flash.a + 0.5);
    trauma = Math.min(1, trauma + 0.8);
    Sfx.explode(x, scale);
    people.blast(x, y, R);
    for (let i = termites.length - 1; i >= 0; i--) {
      if (Math.hypot(termites[i].x - x, termites[i].y - y) < R * 1.3) {
        chips(termites[i].x, termites[i].y, -Math.PI / 2, Math.PI, 4, 300 * K);
        termites.splice(i, 1);
      }
    }
    for (const c of charges) {
      if (!c.boom && Math.hypot(c.x - x, c.y - y) < R * 1.8) {
        c.boom = true;
        later(rnd(0.06, 0.14), () => detonate(c));
      }
    }
  }

  function detonate(c) {
    const i = charges.indexOf(c);
    if (i >= 0) charges.splice(i, 1);
    explodeAt(c.x, c.y, c.scale);
  }

  const hammerHits = [];
  let hammerSwing = 1;

  function punchOut(x, y) {
    const R = rnd(32, 44) * K;
    const outer = irregular(x, y, R, rint(7, 9), 0.3);
    const n = outer.length;
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n;
      const d = makeChunk([[x + rnd(-4, 4) * K, y + rnd(-4, 4) * K], outer[i], outer[j]], chunkSources(false));
      d.vx = (d.x - x) * rnd(3, 7);
      d.vy = (d.y - y) * rnd(2, 5) + rnd(50, 200) * K;
      d.va = rnd(-5, 5);
      debris.push(d);
    }
    cutPoly(outer);
    cracks(x, y, R * 3.2, rint(10, 13));
    shards(x, y, 24, 1.3);
    Sfx.punch(x);
    trauma = Math.min(1, trauma + 0.35);
  }

  let sprayColor = 0;
  let stampNext = null;
  let lastSaw = null;
  let sawDir = -2.3;
  let gunTimer = 0;
  let gunHeat = 0;
  let muzzle = 0;
  let laserLast = null;
  const LASER_ORIGIN = () => [W + 60 * K, H * 0.86];

  const tools = [
    {
      id: 'people', name: 'People', icon: 'person', key: 'P', hint: 'Click to drop a little person. Grab one to pick it up and throw it. Right-click drops a crowd.',
      down(x, y, btn) {
        if (btn === 2) {
          for (let i = 0; i < 6; i++) people.spawn(x + rnd(-60, 60) * K, y + rnd(-30, 10) * K);
          Sfx.plant(x);
          return false;
        }
        if (people.grab(x, y)) return undefined;
        people.spawn(x, y);
        Sfx.plant(x);
        return false;
      },
      hold(dt, x, y) { people.drag(x, y, mouse.vx, mouse.vy); },
      up() { people.release(mouse.vx, mouse.vy); },
      cursor(ctx, x, y) {
        ctx.strokeStyle = 'rgba(0,0,0,0.5)';
        ctx.lineWidth = 3.5 * K;
        ring(ctx, x, y, 7 * K);
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 1.6 * K;
        ring(ctx, x, y, 7 * K);
        iconAt(ctx, 'person', x + 14 * K, y + 12 * K);
      },
    },
    {
      id: 'hammer', name: 'Hammer', icon: 'hammer', key: '1', hint: 'Click to crack. Keep hitting one spot to punch through.',
      down(x, y) {
        hammerSwing = 0;
        const t = now;
        while (hammerHits.length && t - hammerHits[0].t > 4) hammerHits.shift();
        const near = hammerHits.filter((h) => Math.hypot(h.x - x, h.y - y) < 45 * K).length;
        hammerHits.push({ x, y, t });
        const power = Math.min(1, 0.45 + near * 0.25);
        if (near >= 3) {
          punchOut(x, y);
          for (let i = hammerHits.length - 1; i >= 0; i--) if (Math.hypot(hammerHits[i].x - x, hammerHits[i].y - y) < 45 * K) hammerHits.splice(i, 1);
          return;
        }
        people.hit(x, y, 'hammer', 22 * K);
        people.fear(x, y, 320 * K);
        stain(x, y, 22 * K * (0.6 + power), '0,0,0', 0.18 + power * 0.12);
        cracks(x, y, 75 * K * (0.7 + power * 0.8) * rnd(0.85, 1.15));
        shards(x, y, rint(6, 12), 0.7 + power * 0.5);
        trauma = Math.min(1, trauma + 0.22 + power * 0.15);
        Sfx.hammer(x, power);
      },
      cursor(ctx, x, y) {
        const swing = hammerSwing < 1 ? Math.sin(Math.min(1, hammerSwing) * Math.PI) : 0;
        const ang = -0.75 + swing * 0.45;
        ctx.save();
        ctx.translate(x + 62 * K, y + 62 * K);
        ctx.rotate(ang);
        ctx.shadowColor = 'rgba(0,0,0,0.5)';
        ctx.shadowBlur = 10 * K;
        ctx.shadowOffsetY = 6 * K;
        const L = 88 * K;
        const hg = ctx.createLinearGradient(-5 * K, 0, 5 * K, 0);
        hg.addColorStop(0, '#5a3517');
        hg.addColorStop(0.5, '#a8713a');
        hg.addColorStop(1, '#4a2a10');
        ctx.fillStyle = hg;
        ctx.beginPath();
        ctx.roundRect(-4.5 * K, -L + 8 * K, 9 * K, L, 4 * K);
        ctx.fill();
        ctx.fillStyle = '#1d1d20';
        ctx.fillRect(-5 * K, -16 * K, 10 * K, 28 * K);
        const sg = ctx.createLinearGradient(0, -L - 6 * K, 0, -L + 18 * K);
        sg.addColorStop(0, '#e8ebef');
        sg.addColorStop(0.5, '#8f959e');
        sg.addColorStop(1, '#4b4f56');
        ctx.fillStyle = sg;
        ctx.beginPath();
        ctx.roundRect(-22 * K, -L - 6 * K, 44 * K, 22 * K, 3 * K);
        ctx.fill();
        ctx.fillStyle = '#c4c9d0';
        ctx.fillRect(-28 * K, -L - 4 * K, 7 * K, 18 * K);
        ctx.restore();
      },
    },
    {
      id: 'gun', name: 'Machine gun', icon: 'gun', key: '2', hint: 'Hold to fire. Brass piles up.',
      down() { gunTimer = 0; },
      hold(dt, x, y) {
        gunTimer -= dt;
        while (gunTimer <= 0) {
          gunTimer += 1 / 13;
          const spread = (5 + gunHeat * 14) * K;
          const tx = x + gauss() * spread, ty = y + gauss() * spread;
          people.hit(tx, ty, 'bullet', 6 * K);
          people.fear(tx, ty, 420 * K);
          bulletHole(tx, ty);
          spark(tx, ty, rnd(0, TAU), Math.PI, 700 * K, rint(5, 9));
          chips(tx, ty, -Math.PI / 2, 1.2, rint(3, 6), 380 * K);
          if (Math.random() < 0.5) smoke(tx, ty, 1, 26, 1.1);
          shells.push({ x: x + 26 * K, y: y + 8 * K, vx: rnd(260, 460) * K, vy: -rnd(520, 820) * K, a: rnd(0, TAU), va: rnd(18, 34), rest: 0 });
          muzzle = 0.05;
          gunHeat = Math.min(1, gunHeat + 0.06);
          trauma = Math.min(0.55, trauma + 0.07);
          Sfx.gun(x);
          Sfx.impact(tx);
        }
      },
      cursor(ctx, x, y) {
        const g = (10 + gunHeat * 14) * K;
        ctx.strokeStyle = 'rgba(0,0,0,0.55)';
        ctx.lineWidth = 4 * K;
        crosshair(ctx, x, y, g);
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 1.8 * K;
        crosshair(ctx, x, y, g);
        ctx.fillStyle = '#ff3b30';
        ctx.beginPath();
        ctx.arc(x, y, 2.2 * K, 0, TAU);
        ctx.fill();
      },
    },
    {
      id: 'flame', name: 'Flamethrower', icon: 'flame', key: '3', hint: 'Hold to scorch. Linger and it burns through.',
      down(x) { Sfx.loopStart('flame', x); },
      up() { Sfx.loopStop('flame'); },
      hold(dt, x, y) {
        Sfx.loopMove('flame', x);
        people.burn(x, y, 38 * K);
        people.fear(x, y, 260 * K);
        const n = Math.round(rnd(380, 460) * dt);
        for (let i = 0; i < n; i++) {
          const a = rnd(0, TAU), v = rnd(20, 150) * K;
          flame(x + rnd(-8, 8) * K, y + rnd(-8, 8) * K, Math.cos(a) * v, Math.sin(a) * v - rnd(40, 160) * K, rnd(16, 44) * K, rnd(0.35, 0.8));
        }
        for (let i = 0; i < 2; i++) stain(x + rnd(-26, 26) * K, y + rnd(-30, 14) * K, rnd(26, 48) * K, '30,14,4', 0.05);
        const r = 34 * K;
        for (let gy = y - r; gy <= y + r; gy += heat.cell) {
          for (let gx = x - r; gx <= x + r; gx += heat.cell) {
            const d = Math.hypot(gx - x, gy - y);
            if (d > r) continue;
            const idx = gidx(heat, gx, gy);
            if (idx < 0) continue;
            const before = heat.v[idx];
            heat.v[idx] += dt * rnd(0.6, 1.4) * (1 - d / r * 0.7) * 2.6;
            if (before < 1 && heat.v[idx] >= 1) {
              const cx = (Math.floor(gx / heat.cell) + 0.5) * heat.cell + rnd(-4, 4) * K;
              const cy = (Math.floor(gy / heat.cell) + 0.5) * heat.cell + rnd(-4, 4) * K;
              const hr = rnd(8, 13) * K;
              char(cx, cy, hr);
              cutPoly(irregular(cx, cy, hr, 9, 0.4));
              embers.push({ x: cx, y: cy, r: hr * 1.3, t: 0, max: rnd(2.5, 4.5) });
              fires.push({ x: cx, y: cy, life: 0, max: rnd(1.2, 3) });
              Sfx.sizzle(cx);
            }
          }
        }
        trauma = Math.max(trauma, 0.12);
      },
      cursor(ctx, x, y) {
        ctx.strokeStyle = 'rgba(0,0,0,0.5)';
        ctx.lineWidth = 4 * K;
        ring(ctx, x, y, 16 * K);
        ctx.strokeStyle = '#ffb347';
        ctx.lineWidth = 2 * K;
        ring(ctx, x, y, 16 * K);
        iconAt(ctx, 'flame', x + 18 * K, y + 14 * K);
      },
    },
    {
      id: 'saw', name: 'Chainsaw', icon: 'saw', key: '4', hint: 'Hold and drag to cut the screen open.',
      down(x, y) { lastSaw = [x, y]; Sfx.loopStart('saw', x); },
      up() { lastSaw = null; Sfx.loopStop('saw'); },
      hold(dt, x, y) {
        const [lx, ly] = lastSaw || [x, y];
        const dx = x - lx, dy = y - ly;
        const dist = Math.hypot(dx, dy);
        if (dist > 1) {
          const target = Math.atan2(dy, dx);
          let diff = target - sawDir;
          while (diff > Math.PI) diff -= TAU;
          while (diff < -Math.PI) diff += TAU;
          sawDir += diff * Math.min(1, dt * 10);
        }
        const steps = Math.max(1, Math.ceil(dist / (2 * K)));
        for (let s = 1; s <= steps; s++) {
          const px = lx + (dx * s) / steps + rnd(-1, 1) * K, py = ly + (dy * s) / steps + rnd(-1, 1) * K;
          stain(px, py, 14 * K, '24,14,6', 0.1);
          cutCircle(px, py, rnd(4.5, 8.5) * K);
          if (Math.random() < 0.08) {
            const a = rnd(0, TAU), rr = rnd(7, 11) * K;
            cutPoly(irregular(px + Math.cos(a) * rr * 0.5, py + Math.sin(a) * rr * 0.5, rnd(3, 6) * K, 5, 0.5));
          }
        }
        people.cut(lx, ly, x, y, 'saw');
        if (dist <= 1) cutCircle(x + rnd(-2, 2) * K, y + rnd(-2, 2) * K, rnd(5, 8.5) * K);
        lastSaw = [x, y];
        const speed = dist / Math.max(dt, 1e-3);
        const back = sawDir + Math.PI;
        chips(x, y, back, 0.7, Math.min(10, 2 + Math.round(speed / (180 * K))), 650 * K);
        spark(x, y, back, 0.5, 900 * K, Math.random() < 0.6 ? 2 : 1, { life: 0.6 });
        if (Math.random() < 0.12) smoke(x, y, 1, 24, 1.2);
        const inten = Math.min(1, 0.35 + speed / (1600 * K));
        Sfx.loopMove('saw', x, inten);
        trauma = Math.max(trauma, 0.2 + inten * 0.12);
      },
      cursor(ctx, x, y) {
        const run = mouse.down;
        const jx = run ? rnd(-1.5, 1.5) * K : 0, jy = run ? rnd(-1.5, 1.5) * K : 0;
        ctx.save();
        ctx.translate(x + jx, y + jy);
        ctx.rotate(sawDir + Math.PI);
        ctx.shadowColor = 'rgba(0,0,0,0.55)';
        ctx.shadowBlur = 12 * K;
        ctx.shadowOffsetY = 6 * K;
        const L = 110 * K;
        ctx.fillStyle = '#3a3d42';
        ctx.beginPath();
        ctx.roundRect(0, -9 * K, L, 18 * K, 9 * K);
        ctx.fill();
        ctx.shadowColor = 'transparent';
        ctx.fillStyle = '#9aa1ab';
        ctx.beginPath();
        ctx.roundRect(3 * K, -6 * K, L - 6 * K, 12 * K, 6 * K);
        ctx.fill();
        ctx.strokeStyle = '#2a2c30';
        ctx.lineWidth = 2.4 * K;
        ctx.setLineDash([3 * K, 3 * K]);
        ctx.lineDashOffset = run ? -now * 600 * K : 0;
        ctx.beginPath();
        ctx.roundRect(0, -9 * K, L, 18 * K, 9 * K);
        ctx.stroke();
        ctx.setLineDash([]);
        ctx.shadowColor = 'rgba(0,0,0,0.55)';
        ctx.shadowBlur = 12 * K;
        const bg = ctx.createLinearGradient(0, -24 * K, 0, 24 * K);
        bg.addColorStop(0, '#ff8a3d');
        bg.addColorStop(1, '#c2451b');
        ctx.fillStyle = bg;
        ctx.beginPath();
        ctx.roundRect(L - 6 * K, -24 * K, 56 * K, 44 * K, 10 * K);
        ctx.fill();
        ctx.fillStyle = '#1e1f22';
        ctx.beginPath();
        ctx.roundRect(L + 46 * K, -16 * K, 30 * K, 10 * K, 5 * K);
        ctx.fill();
        ctx.fillRect(L + 8 * K, -12 * K, 30 * K, 4 * K);
        ctx.fillRect(L + 8 * K, -4 * K, 30 * K, 4 * K);
        ctx.restore();
      },
    },
    {
      id: 'laser', name: 'Laser', icon: 'laser', key: '5', hint: 'Hold and sweep to slice molten lines.',
      down(x, y) { laserLast = [x, y]; Sfx.loopStart('laser', x); },
      up() { laserLast = null; Sfx.loopStop('laser'); },
      hold(dt, x, y) {
        Sfx.loopMove('laser', x);
        const [lx, ly] = laserLast || [x, y];
        people.cut(lx, ly, x, y, 'laser');
        const dist = Math.hypot(x - lx, y - ly);
        const steps = Math.max(1, Math.ceil(dist / (1.5 * K)));
        for (let s = 1; s <= steps; s++) {
          const px = lx + ((x - lx) * s) / steps, py = ly + ((y - ly) * s) / steps;
          stain(px, py, 6 * K, '30,10,0', 0.35);
          cutCircle(px, py, 1.4 * K);
          if (s % 2 === 0 || steps === 1) trails.push({ x: px, y: py, t: 0 });
        }
        laserLast = [x, y];
        spark(x, y, -Math.PI / 2, 1.4, 520 * K, 3, { life: 0.8, w: 1.1 });
        if (Math.random() < 0.25) smoke(x, y, 1, 22, 1.3);
        Sfx.sizzle(x);
        if (trails.length > 2500) trails.splice(0, trails.length - 2500);
      },
      cursor(ctx, x, y) {
        ctx.strokeStyle = 'rgba(0,0,0,0.5)';
        ctx.lineWidth = 3.5 * K;
        ring(ctx, x, y, 9 * K);
        ctx.strokeStyle = '#ff453a';
        ctx.lineWidth = 1.6 * K;
        ring(ctx, x, y, 9 * K);
        ctx.fillStyle = '#ff453a';
        ctx.beginPath();
        ctx.arc(x, y, 1.8 * K, 0, TAU);
        ctx.fill();
      },
    },
    {
      id: 'spray', name: 'Spray paint', icon: 'spray', key: '6', hint: 'Hold to spray. Scroll or right-click to change colour.',
      down(x, y, btn) {
        if (btn === 2) { this.wheel(1); return false; }
        Sfx.loopStart('spray', x);
      },
      up() { Sfx.loopStop('spray'); },
      wheel(d) {
        sprayColor = (sprayColor + (d > 0 ? 1 : -1) + SPRAY_COLORS.length) % SPRAY_COLORS.length;
        Sfx.click();
      },
      hold(dt, x, y) {
        Sfx.loopMove('spray', x);
        const col = SPRAY_COLORS[sprayColor];
        people.paint(x, y, 22 * K, col);
        bctx.save();
        bctx.globalCompositeOperation = atop();
        bctx.fillStyle = col;
        bctx.globalAlpha = 0.06;
        bctx.beginPath();
        bctx.arc(x, y, 15 * K, 0, TAU);
        bctx.fill();
        const n = Math.round(1500 * dt);
        for (let i = 0; i < n; i++) {
          const r = Math.abs(gauss()) * 22 * K, a = rnd(0, TAU);
          bctx.globalAlpha = rnd(0.25, 0.7);
          bctx.beginPath();
          bctx.arc(x + Math.cos(a) * r, y + Math.sin(a) * r, rnd(0.6, 1.7) * K, 0, TAU);
          bctx.fill();
        }
        bctx.restore();
        const idx = gidx(paint, x, y);
        if (idx >= 0) {
          paint.v[idx] += dt;
          if (paint.v[idx] > 0.45 && paint.v[idx] - dt <= 0.45) {
            drips.push({ x: x + rnd(-8, 8) * K, y: y + rnd(0, 6) * K, v: rnd(60, 110) * K, len: 0, max: rnd(50, 170) * K, w: rnd(2.2, 3.6) * K, col });
          }
        }
      },
      cursor(ctx, x, y) {
        ctx.strokeStyle = 'rgba(0,0,0,0.55)';
        ctx.lineWidth = 3.5 * K;
        ring(ctx, x, y, 20 * K);
        ctx.strokeStyle = 'rgba(255,255,255,0.9)';
        ctx.lineWidth = 1.5 * K;
        ring(ctx, x, y, 20 * K);
        ctx.fillStyle = SPRAY_COLORS[sprayColor];
        ctx.strokeStyle = 'rgba(255,255,255,0.9)';
        ctx.beginPath();
        ctx.arc(x + 24 * K, y + 24 * K, 7 * K, 0, TAU);
        ctx.fill();
        ctx.stroke();
      },
    },
    {
      id: 'stamp', name: 'Stamp', icon: 'stamp', key: '7', hint: 'Click to stamp a verdict on it.',
      select() { if (!stampNext) stampNext = nextStamp(); },
      down(x, y) {
        people.hit(x, y, 'stamp', 40 * K);
        const s = stampNext || nextStamp();
        bctx.save();
        bctx.globalCompositeOperation = atop();
        bctx.globalAlpha = 0.9;
        bctx.translate(x, y);
        bctx.rotate(s.rot);
        bctx.drawImage(s.cv, -s.cv.width / 2, -s.cv.height / 2);
        bctx.restore();
        stampNext = nextStamp();
        trauma = Math.min(1, trauma + 0.12);
        Sfx.stamp(x);
      },
      cursor(ctx, x, y) {
        if (!stampNext) stampNext = nextStamp();
        ctx.save();
        ctx.translate(x, y);
        ctx.rotate(stampNext.rot);
        ctx.globalAlpha = 0.4;
        ctx.drawImage(stampNext.cv, -stampNext.cv.width / 2, -stampNext.cv.height / 2);
        ctx.restore();
        ctx.globalAlpha = 1;
      },
    },
    {
      id: 'termite', name: 'Termites', icon: 'termite', key: '8', hint: 'Click to release a colony. They eat everything.',
      down(x, y) {
        for (let i = 0; i < 6 && termites.length < 90; i++) {
          termites.push({ x: x + rnd(-6, 6) * K, y: y + rnd(-6, 6) * K, h: rnd(0, TAU), turn: 0, sp: rnd(30, 48) * K, age: 0, life: rnd(30, 42), phase: rnd(0, TAU), think: 0 });
        }
        Sfx.plant(x);
      },
      cursor(ctx, x, y) {
        ctx.strokeStyle = 'rgba(0,0,0,0.5)';
        ctx.lineWidth = 3.5 * K;
        ring(ctx, x, y, 10 * K);
        ctx.strokeStyle = '#e9d8b4';
        ctx.lineWidth = 1.6 * K;
        ring(ctx, x, y, 10 * K);
        drawTermite(ctx, { x: x + 20 * K, y: y + 18 * K, h: -0.6, phase: now * 10 }, 1);
      },
    },
    {
      id: 'bomb', name: 'Explosives', icon: 'bomb', key: '9', hint: 'Click to plant a timed charge. Right-click plants a remote one, Space sets them off.',
      down(x, y, btn) {
        charges.push({ x, y, t: 0, fuse: btn === 2 ? Infinity : 1.6, nextBeep: 0, rot: rnd(-0.4, 0.4), scale: 1, boom: false });
        Sfx.plant(x);
        if (btn === 2) toast('Remote charge planted. Press Space to detonate.');
      },
      cursor(ctx, x, y) {
        ctx.strokeStyle = 'rgba(0,0,0,0.5)';
        ctx.lineWidth = 3.5 * K;
        crosshair(ctx, x, y, 8 * K);
        ctx.strokeStyle = '#ffd60a';
        ctx.lineWidth = 1.6 * K;
        crosshair(ctx, x, y, 8 * K);
        iconAt(ctx, 'bomb', x + 18 * K, y + 14 * K);
      },
    },
    {
      id: 'shatter', name: 'Shatter', icon: 'shatter', key: '0', hint: 'The finale. Click and the whole screen breaks away.',
      down(x, y) {
        if (debris.some((d) => !d.floor)) return;
        cracks(x, y, Math.max(W, H) * 0.95, 22);
        cracks(x, y, Math.max(W, H) * 0.4, 14);
        shards(x, y, 30, 1.6);
        trauma = Math.min(1, trauma + 0.45);
        Sfx.crackle(x);
        later(0.6, () => shatterAll(x, y));
      },
      cursor(ctx, x, y) {
        ctx.strokeStyle = 'rgba(0,0,0,0.5)';
        ctx.lineWidth = 3.5 * K;
        crosshair(ctx, x, y, 8 * K);
        ctx.strokeStyle = '#8ad8ff';
        ctx.lineWidth = 1.6 * K;
        crosshair(ctx, x, y, 8 * K);
        iconAt(ctx, 'shatter', x + 18 * K, y + 14 * K);
      },
    },
  ];

  function shatterAll(x, y) {
    const cols = 13, rows = Math.max(5, Math.round((13 * H) / W));
    const pts = [];
    for (let r = 0; r <= rows; r++) {
      pts.push([]);
      for (let c = 0; c <= cols; c++) {
        let px = (c / cols) * W, py = (r / rows) * H;
        if (c > 0 && c < cols) px += rnd(-0.38, 0.38) * (W / cols);
        if (r > 0 && r < rows) py += rnd(-0.38, 0.38) * (H / rows);
        pts[r].push([px, py]);
      }
    }
    people.shatter();
    const srcs = chunkSources(true);
    const maxD = Math.hypot(W, H);
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const a = pts[r][c], b = pts[r][c + 1], d = pts[r + 1][c + 1], e = pts[r + 1][c];
        const tris = Math.random() < 0.5 ? [[a, b, d], [a, d, e]] : [[a, b, e], [b, d, e]];
        for (const t of tris) {
          const ch = makeChunk(t, srcs);
          ch.floor = false;
          const dx = ch.x - x, dy = ch.y - y;
          const dist = Math.hypot(dx, dy) || 1;
          ch.delay = (dist / maxD) * 1.1 + rnd(0, 0.25);
          ch.vx = (dx / dist) * rnd(40, 260) * K;
          ch.vy = (dy / dist) * rnd(40, 200) * K - rnd(0, 120) * K;
          ch.va = rnd(-2.5, 2.5);
          debris.push(ch);
        }
      }
    }
    bctx.clearRect(0, 0, W, H);
    rctx.clearRect(0, 0, W, H);
    gctx.clearRect(0, 0, W, H);
    if (pctx) pctx.drawImage(substrate, 0, 0);
    solid.v.fill(0);
    embers.length = 0;
    trails.length = 0;
    fires.length = 0;
    termites.length = 0;
    charges.length = 0;
    drips.length = 0;
    shells.length = 0;
    for (let i = debris.length - 1; i >= 0; i--) if (debris[i].floor) debris.splice(i, 1);
    Sfx.shatter();
    trauma = 1;
    later(3.2, () => toast('Press R to put your desktop back together.'));
  }

  function crosshair(ctx, x, y, g) {
    const L = 9 * K;
    ctx.beginPath();
    ctx.arc(x, y, g + 3 * K, 0, TAU);
    ctx.moveTo(x - g - L, y); ctx.lineTo(x - g, y);
    ctx.moveTo(x + g, y); ctx.lineTo(x + g + L, y);
    ctx.moveTo(x, y - g - L); ctx.lineTo(x, y - g);
    ctx.moveTo(x, y + g); ctx.lineTo(x, y + g + L);
    ctx.stroke();
  }
  function ring(ctx, x, y, r) {
    ctx.beginPath();
    ctx.arc(x, y, r, 0, TAU);
    ctx.stroke();
  }
  const iconCache = {};
  function iconAt(ctx, name, x, y) {
    const px = Math.round(22 * K);
    const key = name + px;
    if (!iconCache[key]) iconCache[key] = [iconImage(name, 'rgba(0,0,0,0.6)', px), iconImage(name, '#ffffff', px)];
    const [shadow, img] = iconCache[key];
    if (!img.complete) return;
    ctx.drawImage(shadow, x + 1.2 * K, y + 1.2 * K, px, px);
    ctx.drawImage(img, x, y, px, px);
  }

  function drawTermite(ctx, t, alpha) {
    const s = K * 1.05;
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.translate(t.x, t.y);
    ctx.rotate(t.h);
    ctx.fillStyle = 'rgba(0,0,0,0.3)';
    ctx.beginPath();
    ctx.ellipse(-1 * s, 2 * s, 9 * s, 4 * s, 0, 0, TAU);
    ctx.fill();
    ctx.strokeStyle = '#6d4a2a';
    ctx.lineWidth = 0.9 * s;
    for (let i = 0; i < 3; i++) {
      const sw = Math.sin(t.phase + i * 2.1) * 0.5;
      const lx = (1.5 - i * 1.8) * s;
      for (const side of [-1, 1]) {
        const ss = side * (i % 2 ? -sw : sw);
        ctx.beginPath();
        ctx.moveTo(lx, 0);
        ctx.lineTo(lx + (2 - i * 1.6 + ss * 3) * s, side * 4 * s);
        ctx.lineTo(lx + (1 - i * 2.5 + ss * 4) * s, side * 6.5 * s);
        ctx.stroke();
      }
    }
    ctx.fillStyle = '#eadcbd';
    ctx.beginPath();
    ctx.ellipse(-5 * s, 0, 5.6 * s, 3.3 * s, 0, 0, TAU);
    ctx.fill();
    ctx.strokeStyle = 'rgba(150,120,80,0.6)';
    ctx.lineWidth = 0.6 * s;
    for (let i = 1; i < 4; i++) {
      ctx.beginPath();
      ctx.moveTo(-5 * s - 5.6 * s + i * 2.6 * s, -3 * s);
      ctx.lineTo(-5 * s - 5.6 * s + i * 2.6 * s, 3 * s);
      ctx.stroke();
    }
    ctx.fillStyle = '#d9c49a';
    ctx.beginPath();
    ctx.ellipse(1 * s, 0, 2.4 * s, 2.1 * s, 0, 0, TAU);
    ctx.fill();
    ctx.fillStyle = '#9a5626';
    ctx.beginPath();
    ctx.ellipse(4.6 * s, 0, 2.7 * s, 2.4 * s, 0, 0, TAU);
    ctx.fill();
    ctx.strokeStyle = '#3a1d08';
    ctx.lineWidth = 0.9 * s;
    ctx.beginPath();
    ctx.moveTo(6.8 * s, -1.2 * s); ctx.lineTo(8.6 * s, -0.2 * s);
    ctx.moveTo(6.8 * s, 1.2 * s); ctx.lineTo(8.6 * s, 0.2 * s);
    ctx.stroke();
    ctx.strokeStyle = '#7a4a22';
    ctx.lineWidth = 0.6 * s;
    ctx.beginPath();
    ctx.moveTo(6 * s, -1.8 * s); ctx.quadraticCurveTo(8 * s, -4 * s, 10 * s, -4.4 * s);
    ctx.moveTo(6 * s, 1.8 * s); ctx.quadraticCurveTo(8 * s, 4 * s, 10 * s, 4.4 * s);
    ctx.stroke();
    ctx.restore();
  }

  function updateTermites(dt) {
    let chewing = 0;
    for (let i = termites.length - 1; i >= 0; i--) {
      const t = termites[i];
      t.age += dt;
      if (t.age > t.life + 1) { termites.splice(i, 1); continue; }
      t.think -= dt;
      if (t.think <= 0) {
        t.think = rnd(0.15, 0.35);
        let best = t.h, bestScore = -Infinity;
        for (let c = 0; c < 6; c++) {
          const h = t.h + rnd(-1.1, 1.1);
          const px = t.x + Math.cos(h) * 16 * K, py = t.y + Math.sin(h) * 16 * K;
          const idx = gidx(eaten, px, py);
          let score = Math.random() * 0.6;
          if (idx < 0) score -= 5;
          else if (!eaten.v[idx]) score += 1;
          if (score > bestScore) { bestScore = score; best = h; }
        }
        t.turn = best;
      }
      let diff = t.turn - t.h;
      while (diff > Math.PI) diff -= TAU;
      while (diff < -Math.PI) diff += TAU;
      t.h += diff * Math.min(1, dt * 4) + rnd(-0.6, 0.6) * dt;
      t.x += Math.cos(t.h) * t.sp * dt;
      t.y += Math.sin(t.h) * t.sp * dt;
      if (t.x < 4 * K || t.x > W - 4 * K || t.y < 4 * K || t.y > H - 4 * K) {
        t.h += Math.PI * 0.8;
        t.x = clamp(t.x, 4 * K, W - 4 * K);
        t.y = clamp(t.y, 4 * K, H - 4 * K);
      }
      t.phase += dt * t.sp / K * 0.55;
      if (t.age < t.life) {
        const hx = t.x + Math.cos(t.h) * 5 * K, hy = t.y + Math.sin(t.h) * 5 * K;
        const idx = gidx(eaten, hx, hy);
        if (idx >= 0 && !eaten.v[idx]) {
          eaten.v[idx] = 1;
          stain(hx, hy, 8 * K, '58,36,14', 0.16);
          cutPoly(irregular(hx, hy, rnd(3.6, 5.2) * K, 7, 0.35));
          chewing++;
          if (Math.random() < 0.15) {
            bctx.save();
            bctx.globalCompositeOperation = atop();
            bctx.fillStyle = 'rgba(70,46,20,0.6)';
            const bx = t.x - Math.cos(t.h) * 10 * K + rnd(-5, 5) * K, by = t.y - Math.sin(t.h) * 10 * K + rnd(-5, 5) * K;
            bctx.fillRect(bx, by, 1.4 * K, 1.4 * K);
            bctx.restore();
          }
        }
      }
    }
    if (chewing > 0) Sfx.chew(termites.length ? termites[0].x : W / 2, termites.length);
  }

  function updateCharges(dt) {
    for (const c of charges.slice()) {
      c.t += dt;
      if (c.fuse !== Infinity) {
        const left = c.fuse - c.t;
        if (c.t >= c.nextBeep && left > 0.05) {
          Sfx.beep(c.x, left < 0.5);
          c.blink = 0.06;
          c.nextBeep = c.t + Math.max(0.07, left * 0.33);
        }
        if (left <= 0 && !c.boom) {
          c.boom = true;
          detonate(c);
        }
      } else if (c.t >= c.nextBeep) {
        c.blink = 0.05;
        c.nextBeep = c.t + 1;
      }
      if (c.blink > 0) c.blink -= dt;
    }
  }

  function drawCharge(ctx, c) {
    ctx.save();
    ctx.translate(c.x, c.y);
    ctx.rotate(c.rot);
    const s = K;
    ctx.shadowColor = 'rgba(0,0,0,0.55)';
    ctx.shadowBlur = 8 * s;
    ctx.shadowOffsetY = 3 * s;
    ctx.fillStyle = '#3d4a2f';
    ctx.beginPath();
    ctx.roundRect(-20 * s, -12 * s, 40 * s, 24 * s, 3 * s);
    ctx.fill();
    ctx.shadowColor = 'transparent';
    ctx.fillStyle = '#566843';
    ctx.fillRect(-18 * s, -10 * s, 36 * s, 4 * s);
    ctx.fillStyle = '#c9b48a';
    ctx.fillRect(-20 * s, -3 * s, 40 * s, 6 * s);
    ctx.fillStyle = '#16181b';
    ctx.beginPath();
    ctx.roundRect(-9 * s, -8 * s, 18 * s, 11 * s, 2 * s);
    ctx.fill();
    const on = c.blink > 0;
    ctx.fillStyle = on ? '#ff3b30' : '#5a1512';
    ctx.beginPath();
    ctx.arc(4 * s, -2.5 * s, 2.2 * s, 0, TAU);
    ctx.fill();
    ctx.fillStyle = c.fuse === Infinity ? '#30d158' : '#ffd60a';
    ctx.fillRect(-6 * s, -4 * s, 6 * s, 2.5 * s);
    ctx.strokeStyle = '#d23b2a';
    ctx.lineWidth = 1.4 * s;
    ctx.beginPath();
    ctx.moveTo(-9 * s, -5 * s);
    ctx.bezierCurveTo(-16 * s, -16 * s, -4 * s, -20 * s, -12 * s, -11 * s);
    ctx.stroke();
    ctx.restore();
    if (on) {
      ctx.globalCompositeOperation = 'lighter';
      sprite(ctx, SPR.laser, c.x, c.y - 2 * K, 34 * K, 0.8);
      ctx.globalCompositeOperation = 'source-over';
      ctx.globalAlpha = 1;
    }
  }

  function updateDrips(dt) {
    for (let i = drips.length - 1; i >= 0; i--) {
      const d = drips[i];
      const f = d.len / d.max;
      const step = d.v * (1 - f * 0.85) * dt;
      const c = d.ctx || bctx;
      c.save();
      c.globalCompositeOperation = d.ctx ? 'source-over' : atop();
      c.strokeStyle = d.col;
      c.globalAlpha = 0.85;
      c.lineCap = 'round';
      c.lineWidth = d.w * (1 - f * 0.35);
      c.beginPath();
      c.moveTo(d.x, d.y);
      c.lineTo(d.x, d.y + step);
      c.stroke();
      d.y += step;
      d.len += step;
      if (d.len >= d.max || d.y > H) {
        c.fillStyle = d.col;
        c.beginPath();
        c.ellipse(d.x, d.y, d.w * 0.75, d.w * 0.95, 0, 0, TAU);
        c.fill();
        drips.splice(i, 1);
      }
      c.restore();
    }
  }

  // ---------- frame ----------
  let tool = tools[1];

  function update(dt) {
    for (let i = pending.length - 1; i >= 0; i--) {
      if (now >= pending[i].at) {
        const p = pending.splice(i, 1)[0];
        p.fn();
      }
    }
    if (hammerSwing < 1) hammerSwing += dt * 7;
    pmark('u_misc');
    if (mouse.down && tool.hold) tool.hold(dt, mouse.x, mouse.y);
    pmark('u_tool');
    if (!mouse.down || tool.id !== 'gun') gunHeat = Math.max(0, gunHeat - dt * 1.5);
    muzzle = Math.max(0, muzzle - dt);
    for (let i = fires.length - 1; i >= 0; i--) {
      const f = fires[i];
      f.life += dt;
      if (f.life > f.max) { fires.splice(i, 1); continue; }
      const k = 1 - f.life / f.max;
      if (Math.random() < 0.9 * k) flame(f.x + rnd(-6, 6) * K, f.y, rnd(-20, 20) * K, -rnd(40, 120) * K, rnd(14, 30) * K * (0.5 + k), rnd(0.3, 0.7));
    }
    for (let i = embers.length - 1; i >= 0; i--) {
      embers[i].t += dt;
      if (embers[i].t > embers[i].max) embers.splice(i, 1);
    }
    for (let i = trails.length - 1; i >= 0; i--) {
      trails[i].t += dt;
      if (trails[i].t > 1.6) trails.splice(i, 1);
    }
    for (let i = rings.length - 1; i >= 0; i--) {
      rings[i].t += dt;
      if (rings[i].t > rings[i].max) rings.splice(i, 1);
    }
    const ivx = (mouse.x - mouse.lx) / Math.max(dt, 1e-3), ivy = (mouse.y - mouse.ly) / Math.max(dt, 1e-3);
    mouse.vx = mouse.vx * 0.55 + ivx * 0.45;
    mouse.vy = mouse.vy * 0.55 + ivy * 0.45;
    mouse.lx = mouse.x;
    mouse.ly = mouse.y;
    updateCharges(dt);
    pmark('u_misc');
    people.update(dt);
    pmark('u_people');
    updateTermites(dt);
    pmark('u_termites');
    updateDrips(dt);
    pmark('u_drips');
    updateParticles(dt);
    pmark('u_particles');
    updateDebris(dt);
    updateShells(dt);
    pmark('u_debris');
    updateDock(dt);
    flash.a = Math.max(0, flash.a - dt * 2.4);
    trauma = Math.max(0, trauma - dt * 1.5);
    if (fade) {
      fade.t += dt;
      if (fade.t > 0.45) fade = null;
    }
  }

  function render() {
    const ctx = vctx;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'source-over';
    const s = trauma * trauma;
    const ox = s * 26 * K * (Math.sin(now * 53) * 0.6 + Math.sin(now * 31.7 + 1.3) * 0.4);
    const oy = s * 26 * K * (Math.sin(now * 47.3 + 2.1) * 0.6 + Math.sin(now * 29.1 + 0.4) * 0.4);
    const rot = s * 0.012 * Math.sin(now * 37.9);
    const shaking = s > 0.0005;
    if (live) ctx.clearRect(0, 0, W, H);
    if (shaking) ctx.drawImage(substrate, 0, 0);
    ctx.translate(W / 2 + ox, H / 2 + oy);
    ctx.rotate(rot);
    ctx.translate(-W / 2, -H / 2);
    if (live) {
      if (shaking || liveSim) ctx.drawImage(deskSource(), 0, 0, W, H);
      ctx.drawImage(base, 0, 0);
      ctx.drawImage(pit, 0, 0);
    } else {
      ctx.drawImage(substrate, 0, 0);
      ctx.drawImage(base, 0, 0);
    }
    ctx.drawImage(rubble, 0, 0);
    pmark('r_layers');

    ctx.globalCompositeOperation = 'lighter';
    for (const e of embers) {
      const f = e.t / e.max;
      const fl = 0.75 + Math.sin(now * 13 + e.x) * 0.15 + Math.random() * 0.1;
      sprite(ctx, SPR.orange, e.x, e.y, e.r * 3.2, Math.pow(1 - f, 1.6) * 0.75 * fl);
      sprite(ctx, SPR.red, e.x, e.y, e.r * 5, Math.pow(1 - f, 2) * 0.35);
    }
    for (const t of trails) {
      const f = t.t / 1.6;
      sprite(ctx, SPR.orange, t.x, t.y, 15 * K, Math.pow(1 - f, 2) * 0.55);
      if (t.t < 0.25) sprite(ctx, SPR.white, t.x, t.y, 7 * K, (1 - t.t / 0.25) * 0.8);
    }
    ctx.globalCompositeOperation = 'source-over';
    ctx.globalAlpha = 1;

    pmark('r_glow');
    for (const c of charges) drawCharge(ctx, c);
    for (const t of termites) drawTermite(ctx, t, t.age > t.life ? Math.max(0, 1 - (t.age - t.life)) : 1);
    pmark('r_actors');
    let shadowsMade = 0;
    for (const d of debris) {
      if (d.delay > 0 && !d.floor) {
        ctx.save();
        ctx.translate(d.x, d.y);
        ctx.rotate(d.a);
        ctx.drawImage(d.cv, -d.ox, -d.oy);
        ctx.restore();
        continue;
      }
      if (!d.sh && shadowsMade < 3) { chunkShadow(d); shadowsMade++; }
      if (d.sh) {
        ctx.save();
        ctx.translate(d.x, d.y + 8 * K);
        ctx.rotate(d.a);
        ctx.drawImage(d.sh, -d.ox - d.shPad, -d.oy - d.shPad);
        ctx.restore();
      }
      ctx.save();
      ctx.translate(d.x, d.y);
      ctx.rotate(d.a);
      ctx.drawImage(d.cv, -d.ox, -d.oy);
      ctx.restore();
    }
    pmark('r_debris');
    people.draw(ctx);
    pmark('r_people');
    for (const sh of shells) {
      ctx.save();
      ctx.translate(sh.x, sh.y);
      ctx.rotate(sh.a);
      ctx.drawImage(SPR.shell, -7 * K, -2.6 * K, 14 * K, 5.2 * K);
      ctx.restore();
    }
    drawParticles(ctx);
    pmark('r_particles');

    ctx.globalCompositeOperation = 'lighter';
    for (const r of rings) {
      const f = r.t / r.max;
      ctx.globalAlpha = (1 - f) * 0.6;
      ctx.strokeStyle = '#fff3dc';
      ctx.lineWidth = (14 * (1 - f) + 1) * K;
      ctx.beginPath();
      ctx.arc(r.x, r.y, r.r * Math.sqrt(f), 0, TAU);
      ctx.stroke();
      sprite(ctx, SPR.yellow, r.x, r.y, r.r * 1.6 * (0.4 + f), (1 - f) * 0.9);
      ctx.globalAlpha = 1;
    }
    if (mouse.down && tool.id === 'laser') drawBeam(ctx);
    if (muzzle > 0 && tool.id === 'gun') {
      const mx = mouse.x, my = mouse.y;
      sprite(ctx, SPR.yellow, mx, my, 120 * K, 0.9);
      sprite(ctx, SPR.white, mx, my, 50 * K, 1);
      ctx.globalAlpha = 0.9;
      ctx.strokeStyle = '#fff2c0';
      ctx.lineWidth = 3 * K;
      ctx.beginPath();
      const a0 = rnd(0, TAU);
      for (let i = 0; i < 5; i++) {
        const a = a0 + (i / 5) * TAU;
        ctx.moveTo(mx, my);
        ctx.lineTo(mx + Math.cos(a) * rnd(26, 46) * K, my + Math.sin(a) * rnd(26, 46) * K);
      }
      ctx.stroke();
    }
    ctx.globalCompositeOperation = 'source-over';
    ctx.globalAlpha = 1;

    ctx.setTransform(1, 0, 0, 1, 0, 0);
    if (flash.a > 0) {
      ctx.fillStyle = `rgba(255,246,228,${flash.a})`;
      ctx.fillRect(0, 0, W, H);
    }
    if (fade) {
      ctx.globalAlpha = 1 - fade.t / 0.45;
      ctx.drawImage(fade.cv, 0, 0);
      ctx.globalAlpha = 1;
    }
    if (mouse.inside && tool.cursor) tool.cursor(ctx, mouse.x, mouse.y);
    pmark('r_fx');
  }

  function drawBeam(ctx) {
    const [ox, oy] = LASER_ORIGIN();
    const x = mouse.x, y = mouse.y;
    const fl = 0.85 + Math.random() * 0.3;
    ctx.lineCap = 'round';
    const layers = [[22, 'rgba(255,30,30,0.16)'], [10, 'rgba(255,60,50,0.45)'], [4.5, 'rgba(255,140,120,0.85)'], [1.8, 'rgba(255,255,255,0.95)']];
    for (const [w, c] of layers) {
      ctx.strokeStyle = c;
      ctx.lineWidth = w * K * fl;
      ctx.beginPath();
      ctx.moveTo(ox, oy);
      ctx.lineTo(x, y);
      ctx.stroke();
    }
    sprite(ctx, SPR.laser, x, y, 140 * K * fl, 0.8);
    sprite(ctx, SPR.white, x, y, 34 * K * fl, 1);
    ctx.globalAlpha = 1;
  }

  let lastT = 0;
  function frame(ts) {
    const t = ts / 1000;
    const dt = lastT ? Math.min(1 / 30, Math.max(0, t - lastT)) : 1 / 60;
    lastT = t;
    now += dt;
    if (prof.on) { prof.cur = {}; prof.t = performance.now(); }
    const t0 = performance.now();
    update(dt);
    render();
    if (prof.on) {
      prof.cur.total = performance.now() - t0;
      prof.cur.interval = (t - (prof.lastTs || t)) * 1000;
      prof.lastTs = t;
      prof.cur.particles = particles.length;
      prof.cur.debris = debris.length;
      prof.rows.push(prof.cur);
    }
    requestAnimationFrame(frame);
  }

  // ---------- UI ----------
  let toastTimer = 0;
  function toast(msg, ms = 2600) {
    toastEl.textContent = msg;
    toastEl.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => toastEl.classList.remove('show'), ms);
  }
  let hintGone = false;
  function dismissHint() {
    if (hintGone) return;
    hintGone = true;
    hintEl.classList.add('gone');
    dockAuto = true;
  }

  let labelTimer = 0;
  function showLabel(html, ms) {
    labelEl.innerHTML = html;
    labelEl.classList.add('show');
    clearTimeout(labelTimer);
    if (ms) labelTimer = setTimeout(() => labelEl.classList.remove('show'), ms);
  }
  function hideLabel() {
    clearTimeout(labelTimer);
    labelEl.classList.remove('show');
  }
  function toolLabel(t) {
    return `${t.name}<small>${t.key} · ${t.hint}</small>`;
  }

  const buttons = {};
  function selectTool(t, announce) {
    if (tool === t) return;
    if (mouse.down && tool.up) tool.up(mouse.x, mouse.y);
    mouse.down = false;
    tool = t;
    if (t.select) t.select();
    Object.values(buttons).forEach((b) => b.classList.toggle('active', b.dataset.tool === t.id));
    if (announce) showLabel(toolLabel(t), 2200);
  }

  function makeButton(parent, { icon, title, key, onClick, cls }) {
    const b = document.createElement('button');
    b.className = `btn ${cls || ''}`;
    b.innerHTML = iconSvg(icon) + (key ? `<span class="key">${key}</span>` : '');
    b.setAttribute('aria-label', title);
    b.addEventListener('click', (e) => {
      e.stopPropagation();
      Sfx.resume();
      onClick(b);
    });
    b.addEventListener('mouseenter', () => showLabel(title));
    b.addEventListener('mouseleave', hideLabel);
    parent.appendChild(b);
    return b;
  }

  let dockHidden = false;
  let dockAuto = false;
  let dockNear = 0;
  let cssY = 0;
  function setDock(hidden) {
    dockHidden = hidden;
    dockEl.classList.toggle('hidden', hidden);
    dockShowEl.classList.toggle('show', hidden);
  }
  function updateDock(dt) {
    if (dockHidden) return;
    const near = cssY > innerHeight - 120 || dockEl.matches(':hover');
    if (near) dockNear = 0;
    else dockNear += dt;
    dockEl.classList.toggle('peek', dockAuto && dockNear > 1.1 && !(mouse.down && people.isGrabbing() && cssY > innerHeight - 120));
  }

  function buildDock() {
    const tg = document.getElementById('tools');
    for (const t of tools) {
      const b = makeButton(tg, { icon: t.icon, title: toolLabel(t), key: t.key, onClick: () => { Sfx.click(); selectTool(t); } });
      b.dataset.tool = t.id;
      buttons[t.id] = b;
    }
    const ag = document.getElementById('actions');
    makeButton(ag, { icon: 'reset', title: 'Restore desktop<small>R</small>', key: 'R', onClick: reset });
    makeButton(ag, { icon: 'save', title: 'Save a screenshot<small>S · to Pictures\\Wreckspace</small>', key: 'S', onClick: save });
    const sb = makeButton(ag, { icon: 'sound', title: 'Sound on/off<small>M</small>', key: 'M', onClick: (b) => toggleSound(b) });
    buttons._sound = sb;
    makeButton(ag, { icon: 'hide', title: 'Hide dock<small>Tab</small>', onClick: () => setDock(true) });
    makeButton(ag, { icon: 'exit', title: 'Quit<small>Esc · your real desktop is untouched</small>', key: 'Esc', cls: 'danger', onClick: quit });

    dockShowEl.addEventListener('click', () => setDock(false));
  }

  function toggleSound(b = buttons._sound) {
    const m = Sfx.toggleMute();
    b.innerHTML = iconSvg(m ? 'muted' : 'sound') + '<span class="key">M</span>';
    b.classList.toggle('off', m);
    toast(m ? 'Sound off' : 'Sound on', 1200);
  }

  function composite() {
    const c = makeCanvas(W, H);
    const g = c.getContext('2d');
    if (live) {
      g.drawImage(deskSource(), 0, 0, W, H);
      g.drawImage(base, 0, 0);
      g.drawImage(pit, 0, 0);
    } else {
      g.drawImage(substrate, 0, 0);
      g.drawImage(base, 0, 0);
    }
    g.drawImage(rubble, 0, 0);
    for (const d of debris) {
      if (d.delay > 0 && !d.floor) {
        g.save();
        g.translate(d.x, d.y);
        g.rotate(d.a);
        g.drawImage(d.cv, -d.ox, -d.oy);
        g.restore();
      }
    }
    return c;
  }

  function reset() {
    fade = { cv: composite(), t: 0 };
    bctx.globalCompositeOperation = 'source-over';
    bctx.clearRect(0, 0, W, H);
    if (live) pctx.clearRect(0, 0, W, H);
    else bctx.drawImage(original, 0, 0);
    rctx.clearRect(0, 0, W, H);
    gctx.clearRect(0, 0, W, H);
    solid.v.fill(1);
    people.reset();
    for (const a of [particles, debris, shells, embers, trails, termites, charges, drips, fires, rings, pending, hammerHits]) a.length = 0;
    heat.v.fill(0);
    paint.v.fill(0);
    eaten.v.fill(0);
    flash.a = 0;
    trauma = 0;
    Sfx.stopAll();
    if (mouse.down && tool.down && tool.hold) tool.down(mouse.x, mouse.y, 0);
    Sfx.click();
    toast('Desktop restored', 1200);
  }

  let saving = false;
  async function save() {
    if (saving) return;
    saving = true;
    try {
      const c = composite();
      const blob = await new Promise((r) => c.toBlob(r, 'image/png'));
      const bytes = new Uint8Array(await blob.arrayBuffer());
      const file = await host.savePng(bytes);
      flash.a = Math.max(flash.a, 0.35);
      Sfx.click();
      toast(`Saved to ${file}`, 3500);
      lastSaved = file;
    } catch (err) {
      toast(`Could not save: ${err.message}`, 3500);
    } finally {
      saving = false;
    }
  }
  let lastSaved = null;

  function quit() {
    Sfx.stopAll();
    host.quit(0);
  }

  function toDevice(e) {
    return [e.clientX * SX, e.clientY * SX];
  }

  function bindInput() {
    view.addEventListener('pointerdown', (e) => {
      Sfx.resume();
      dismissHint();
      const [x, y] = toDevice(e);
      mouse.x = x; mouse.y = y; mouse.inside = true;
      if (e.button !== 0 && e.button !== 2) return;
      try { view.setPointerCapture(e.pointerId); } catch (_) { /* synthetic events have no live pointer */ }
      const r = tool.down ? tool.down(x, y, e.button) : undefined;
      if (r !== false && e.button === 0 && tool.hold) {
        mouse.down = true;
        mouse.button = 0;
      }
    });
    window.addEventListener('pointermove', (e) => { cssY = e.clientY; }, true);
    view.addEventListener('pointermove', (e) => {
      const [x, y] = toDevice(e);
      mouse.x = x; mouse.y = y; mouse.inside = true;
    });
    const release = (e) => {
      if (e.button !== 0 && e.type === 'pointerup') return;
      if (mouse.down) {
        mouse.down = false;
        if (tool.up) tool.up(mouse.x, mouse.y);
      }
    };
    view.addEventListener('pointerup', release);
    view.addEventListener('pointercancel', release);
    view.addEventListener('pointerleave', () => { mouse.inside = false; });
    view.addEventListener('pointerenter', () => { mouse.inside = true; });
    view.addEventListener('contextmenu', (e) => e.preventDefault());
    view.addEventListener('wheel', (e) => {
      if (tool.wheel) tool.wheel(e.deltaY);
    }, { passive: true });
    window.addEventListener('blur', () => {
      if (mouse.down) { mouse.down = false; if (tool.up) tool.up(); }
    });
    window.addEventListener('keydown', (e) => {
      if (e.repeat && e.key !== ' ') return;
      const k = e.key;
      if (k === 'Escape') { quit(); return; }
      dismissHint();
      const t = tools.find((x) => x.key.toLowerCase() === k.toLowerCase());
      if (t) { Sfx.click(); selectTool(t, true); return; }
      const lk = k.toLowerCase();
      if (lk === 'p') return;
      if (lk === 'r') reset();
      else if (lk === 's') save();
      else if (lk === 'm') toggleSound();
      else if (k === 'Tab' || lk === 'h') { e.preventDefault(); setDock(!dockHidden); }
      else if (k === ' ') {
        e.preventDefault();
        const remotes = charges.filter((c) => c.fuse === Infinity && !c.boom);
        remotes.forEach((c, i) => { c.boom = true; later(i * 0.12, () => detonate(c)); });
      }
    });
  }

  function findLedges() {
    const sc = 2;
    const w2 = Math.floor(W / sc), h2 = Math.floor(H / sc);
    const c = makeCanvas(w2, h2);
    const g = c.getContext('2d', { willReadFrequently: true });
    g.drawImage(original, 0, 0, w2, h2);
    const d = g.getImageData(0, 0, w2, h2).data;
    const lum = new Float32Array(w2 * h2);
    for (let i = 0; i < w2 * h2; i++) lum[i] = d[i * 4] * 0.3 + d[i * 4 + 1] * 0.59 + d[i * 4 + 2] * 0.11;
    const minRun = Math.round((110 * K) / sc);
    const raw = [];
    for (let y = 2; y < h2 - 2; y++) {
      let start = -1, last = -1;
      for (let x = 0; x <= w2; x++) {
        const e = x < w2 && Math.abs(lum[(y + 1) * w2 + x] - lum[(y - 1) * w2 + x]) > 22;
        if (e) {
          if (start < 0) start = x;
          last = x;
        } else if (start >= 0 && (x - last > 3 || x === w2)) {
          if (last - start >= minRun) raw.push({ y: y * sc, x0: start * sc, x1: last * sc });
          start = -1;
        }
      }
    }
    raw.sort((a, b) => a.y - b.y);
    const kept = [];
    for (const L of raw) {
      if (L.y < 40 * K || L.y > H - 6 * K) continue;
      const dup = kept.some((k) => L.y - k.y < 12 * K && Math.min(k.x1, L.x1) - Math.max(k.x0, L.x0) > 0.4 * Math.min(k.x1 - k.x0, L.x1 - L.x0));
      if (!dup) kept.push(L);
    }
    kept.sort((a, b) => (b.x1 - b.x0) - (a.x1 - a.x0));
    return kept.slice(0, 90).sort((a, b) => a.y - b.y);
  }

  async function startDeskStream() {
    try {
      // Without capture exclusion the stream would film this window and feed the damage back into itself.
      if (!(await host.captureExcluded())) throw new Error('window cannot be hidden from capture');
      const stream = await navigator.mediaDevices.getDisplayMedia({ video: { frameRate: 30 }, audio: false });
      const v = document.createElement('video');
      v.muted = true;
      v.srcObject = stream;
      await v.play();
      deskVideo = v;
    } catch (e) {
      console.log(`live desktop stream unavailable, using the snapshot: ${e.message}`);
    }
  }

  async function boot() {
    let info = { png: null, selftest: false };
    try { info = await host.getShot(); } catch (_) { /* fall through to the stand-in desktop */ }
    const query = new URLSearchParams(location.search);
    selftest = !!info.selftest || query.has('selftest');
    liveSim = query.has('livesim');
    live = !!info.live || liveSim;
    vctx = view.getContext('2d', { alpha: live && !liveSim });
    if (live && !liveSim) document.documentElement.style.background = document.body.style.background = 'transparent';
    let img = null;
    if (info.png) {
      try { img = await createImageBitmap(new Blob([info.png], { type: 'image/png' })); } catch (_) { img = null; }
    }
    W = img ? img.width : Math.round(innerWidth * devicePixelRatio);
    H = img ? img.height : Math.round(innerHeight * devicePixelRatio);
    K = H / 1080;
    view.width = W;
    view.height = H;
    const fitView = () => {
      if (selftest) {
        view.style.width = '100vw';
        view.style.height = '100vh';
        SX = W / innerWidth;
        return;
      }
      const dpr = img ? W / Math.round(screen.width * devicePixelRatio) * devicePixelRatio : devicePixelRatio;
      view.style.width = `${W / dpr}px`;
      view.style.height = `${H / dpr}px`;
      SX = dpr;
    };
    fitView();
    buildSprites();
    original = makeCanvas(W, H);
    const og = original.getContext('2d');
    if (img) og.drawImage(img, 0, 0);
    else og.drawImage(fakeDesktop(W, H), 0, 0);
    base = makeCanvas(W, H);
    bctx = base.getContext('2d');
    if (!live) bctx.drawImage(original, 0, 0);
    rubble = makeCanvas(W, H);
    rctx = rubble.getContext('2d');
    gore = rubble;
    gctx = rctx;
    buildSubstrate();
    if (live) {
      pit = makeCanvas(W, H);
      pctx = pit.getContext('2d');
      pitPat = pctx.createPattern(substrate, 'no-repeat');
      desk = makeCanvas(W, H);
      if (!liveSim) startDeskStream();
    }
    buildSampler();
    solid = grid(4 * K);
    solid.v.fill(1);
    ledges = findLedges();
    heat = grid(10 * K);
    paint = grid(14 * K);
    eaten = grid(4.5 * K);
    Sfx.init({ silent: selftest || new URLSearchParams(location.search).has('mute') });
    Sfx.setWidth(W);
    people = createPeople({ W, H, K, isSolid, ledges, gctx, rctx, flame, smoke, drips, Sfx, addTrauma: (v) => { trauma = Math.min(1, trauma + v); } });
    buildDock();
    buttons.hammer.classList.add('active');
    bindInput();
    window.addEventListener('resize', fitView);
    if (!img && !selftest) toast('Could not capture the desktop, using a stand-in.', 4000);
    setTimeout(dismissHint, 6000);
    requestAnimationFrame(frame);
    window.Wreck = {
      ready: true,
      selectTool: (id) => selectTool(tools.find((t) => t.id === id), true),
      alphaAt(x, y) {
        const px = Math.round(x * SX), py = Math.round(y * SX);
        return live ? 255 - pctx.getImageData(px, py, 1, 1).data[3] : bctx.getImageData(px, py, 1, 1).data[3];
      },
      live: () => ({ live, liveSim, stream: !!deskVideo }),
      // Mean brightness of the desktop stream across the middle of the screen, and the share of
      // sampled points where the stream differs from the snapshot taken before the window opened.
      streamProbe() {
        const src = deskSource();
        if (!live || src === original) return null;
        const c = makeCanvas(64, 36), g = c.getContext('2d', { willReadFrequently: true });
        g.drawImage(src, 0, 0, 64, 36);
        const a = g.getImageData(0, 0, 64, 36).data;
        g.drawImage(original, 0, 0, 64, 36);
        const b = g.getImageData(0, 0, 64, 36).data;
        let lum = 0, diff = 0;
        for (let i = 0; i < a.length; i += 4) {
          lum += (a[i] + a[i + 1] + a[i + 2]) / 3;
          if (Math.abs(a[i] - b[i]) + Math.abs(a[i + 1] - b[i + 1]) + Math.abs(a[i + 2] - b[i + 2]) > 60) diff++;
        }
        return { lum: Math.round(lum / (a.length / 4)), changed: +(diff / (a.length / 4)).toFixed(3) };
      },
      rubbleAlphaAt(x, y) { return rctx.getImageData(Math.round(x * SX), Math.round(y * SX), 1, 1).data[3]; },
      counts: () => ({ particles: particles.length, debris: debris.length, shells: shells.length, termites: termites.length, charges: charges.length, drips: drips.length, embers: embers.length }),
      size: () => ({ W, H, K, SX }),
      lastSaved: () => lastSaved,
      sprayColor: () => sprayColor,
      profStart() { prof.rows = []; prof.lastTs = 0; prof.on = true; },
      profStop() { prof.on = false; return prof.rows; },
      people: () => people.counts(),
      figs: () => people.figs.map((f) => [Math.round(f.x / SX), Math.round(f.y / SX), f.mode]),
      fake: !img,
      ledges: () => ledges.length,
      ledgeList: () => ledges.map((l) => [l.y | 0, l.x0 | 0, l.x1 | 0]),
      goreAlphaAt(x, y) { return gctx.getImageData(Math.round(x * SX), Math.round(y * SX), 1, 1).data[3]; },
      shellDump: () => shells.map((s) => ({ x: s.x | 0, y: s.y | 0, vx: s.vx | 0, vy: s.vy | 0, ground: +(s.ground || 0).toFixed(2), rest: +s.rest.toFixed(2), age: +(s.age || 0).toFixed(2) })),
      debrisDump: () => debris.map((d) => ({ x: d.x | 0, y: d.y | 0, vx: d.vx | 0, vy: d.vy | 0, va: +d.va.toFixed(2), hit: +d.hit.toFixed(2), floor: d.floor, delay: +d.delay.toFixed(2) })),
    };
  }

  boot();
})();
