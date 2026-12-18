// Stick figures: walk the window edges while alive, become verlet ragdolls when they die.
function createPeople(env) {
  const { W, H, K, isSolid, ledges, gctx, rctx, flame, smoke, drips } = env;
  const TAU = Math.PI * 2;
  const rnd = (a, b) => a + Math.random() * (b - a);
  const rint = (a, b) => Math.floor(rnd(a, b + 1));
  const pick = (a) => a[Math.floor(Math.random() * a.length)];
  const G = 2300 * K;
  const STEP = 1 / 60;
  const B = 1.35;

  const figs = [];
  const rags = [];
  const drops = [];
  const gibs = [];
  const bleeders = [];
  let grabbed = null;
  let acc = 0;

  const PANIC = ['AAAH!', 'my files!', 'why?!', 'not the desktop!', 'I had unsaved work', 'call IT!', 'ctrl+Z! ctrl+Z!', 'run!', 'this is fine', 'mommy', 'NOPE'];
  const IDLE = ['nice wallpaper', 'hello?', 'so many icons', 'who closed my tab', '*whistles*', 'is it lunch yet', 'hmm', 'I live here now'];
  const FIRE = ['HOT HOT HOT', 'AAAAAH', 'water!', 'stop drop and roll!'];
  const BLOOD = ['#7d0606', '#930b0b', '#a81010', '#6a0404'];

  const NAMES = ['head', 'neck', 'hip', 'eL', 'hL', 'eR', 'hR', 'kL', 'fL', 'kR', 'fR'];
  const LINKS = [[0, 1], [1, 2], [1, 3], [3, 4], [1, 5], [5, 6], [2, 7], [7, 8], [2, 9], [9, 10]];

  function supported(L, x) {
    if (!L) return true;
    return x >= L.x0 && x <= L.x1 && isSolid(x, L.y + 3 * K);
  }
  function landing(x, y0, y1) {
    let best = null;
    for (const L of ledges) {
      if (L.y >= y0 && L.y <= y1 && x >= L.x0 && x <= L.x1 && isSolid(x, L.y + 3 * K) && (!best || L.y < best.y)) best = L;
    }
    return best;
  }

  function say(f, list, chance = 1) {
    if (Math.random() > chance) return;
    if (f.say && f.say.t > 0.6) return;
    f.say = { text: pick(list), t: 2.2 };
  }

  function spawn(x, y) {
    if (figs.length >= 60) return null;
    const f = {
      x, y, vx: rnd(-30, 30) * K, vy: 0, dir: Math.random() < 0.5 ? -1 : 1,
      mode: 'fall', L: null, t: 0, phase: rnd(0, TAU), color: '#121212',
      speed: rnd(40, 58) * K, think: rnd(1, 3), burn: 0, fear: 0, fx: x,
      s: rnd(0.92, 1.08) * B, say: null, stun: 0, lean: 0,
    };
    figs.push(f);
    return f;
  }

  // ---------- pose ----------
  function pose(f) {
    const s = K * f.s;
    const p = f.phase;
    const d = f.dir;
    let lA, lB, bA, bB, aA, aB, fA, fB, lean = 0;
    const moving = f.mode === 'walk' || f.mode === 'panic' || f.mode === 'burn';
    if (f.mode === 'fall') {
      lA = Math.sin(p * 1.3) * 0.7; lB = -lA;
      bA = 0.6; bB = 0.3;
      aA = Math.PI - 0.6 + Math.sin(p * 2.1) * 0.7; aB = -(Math.PI - 0.6) + Math.sin(p * 2.4 + 1) * 0.7;
      fA = 0.4; fB = -0.4;
    } else if (f.mode === 'held') {
      const sw = Math.sin(f.t * 3) * 0.25;
      lA = 0.15 + sw; lB = -0.1 + sw; bA = 0.2; bB = 0.15;
      aA = 2.6 + sw; aB = -2.6 + sw; fA = 0.3; fB = -0.3;
    } else if (moving && f.stun <= 0) {
      const amp = f.mode === 'walk' ? 0.5 : 0.75;
      lA = Math.sin(p) * amp; lB = -lA;
      bA = Math.max(0, -Math.cos(p)) * 0.9 + 0.1; bB = Math.max(0, Math.cos(p)) * 0.9 + 0.1;
      if (f.mode === 'walk') {
        aA = -lA * 0.8; aB = lA * 0.8; fA = 0.4; fB = 0.4;
      } else {
        aA = 2.7 + Math.sin(p * 1.7) * 0.4; aB = -2.7 + Math.sin(p * 1.9) * 0.4; fA = 0.5; fB = -0.5;
        lean = 0.18;
      }
      if (f.mode === 'walk') lean = 0.05;
    } else {
      const br = Math.sin(f.t * 2.2) * 0.04;
      lA = 0.12; lB = -0.12; bA = 0.05; bB = 0.05;
      aA = 0.18 + br; aB = -0.18 - br; fA = 0.15; fB = -0.15;
      if (f.stun > 0) { bA = 0.9; bB = 0.9; lA = 0.5; lB = -0.3; lean = 0.25; }
      if (f.wave > 0) { aB = Math.PI - 0.4 + Math.sin(f.t * 12) * 0.35; fB = 0.6; }
    }
    const thigh = 7 * s, shin = 7 * s, torso = 13 * s, upper = 6 * s, fore = 6 * s;
    const dirv = (a) => [Math.sin(a) * d, Math.cos(a)];
    const legDrop = (a, b) => thigh * Math.cos(a) + shin * Math.cos(a - b);
    const hipY = f.y - Math.max(legDrop(lA, bA), legDrop(lB, bB));
    const hip = [f.x, hipY];
    const limb = (root, a1, l1, a2, l2) => {
      const v1 = dirv(a1);
      const j = [root[0] + v1[0] * l1, root[1] + v1[1] * l1];
      const v2 = dirv(a2);
      return [j, [j[0] + v2[0] * l2, j[1] + v2[1] * l2]];
    };
    const [kL, fL] = limb(hip, lA, thigh, lA - bA, shin);
    const [kR, fR] = limb(hip, lB, thigh, lB - bB, shin);
    const neck = [hip[0] + Math.sin(lean) * torso * d, hip[1] - Math.cos(lean) * torso];
    const head = [neck[0] + Math.sin(lean) * 6 * s * d, neck[1] - 6 * s];
    const [eL, hL] = limb(neck, aA, upper, aA + fA, fore);
    const [eR, hR] = limb(neck, aB, upper, aB + fB, fore);
    return [head, neck, hip, eL, hL, eR, hR, kL, fL, kR, fR];
  }

  // ---------- blood ----------
  function blood(x, y, vx, vy, n, spread, speed) {
    for (let i = 0; i < n; i++) {
      const a = Math.atan2(vy, vx) + rnd(-spread, spread);
      const v = speed * rnd(0.25, 1);
      drops.push({ x, y, vx: Math.cos(a) * v + rnd(-40, 40) * K, vy: Math.sin(a) * v, r: rnd(1, 3.2) * K, life: 0, max: rnd(0.12, 0.6), col: pick(BLOOD) });
    }
    if (drops.length > 2500) drops.splice(0, drops.length - 2500);
  }
  function burst(x, y, n, speed = 420) {
    for (let i = 0; i < n; i++) {
      const a = rnd(0, TAU);
      const v = speed * K * rnd(0.15, 1);
      drops.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - rnd(80, 220) * K, r: rnd(1.1, 3.8) * K, life: 0, max: rnd(0.12, 0.55), col: pick(BLOOD) });
    }
  }

  function splat(x, y, r, vx = 0, vy = 0) {
    const col = pick(BLOOD);
    gctx.save();
    gctx.fillStyle = col;
    gctx.globalAlpha = 0.92;
    const sp = Math.hypot(vx, vy);
    const a = Math.atan2(vy, vx);
    gctx.beginPath();
    gctx.ellipse(x, y, r * (1 + Math.min(1.6, sp / (900 * K))), r, a, 0, TAU);
    gctx.fill();
    const n = rint(1, 4) + (r > 4 * K ? 4 : 0);
    for (let i = 0; i < n; i++) {
      const aa = (sp > 50 * K ? a : rnd(0, TAU)) + rnd(-0.6, 0.6);
      const dd = r * rnd(1.2, 3.2);
      gctx.beginPath();
      gctx.arc(x + Math.cos(aa) * dd, y + Math.sin(aa) * dd, r * rnd(0.15, 0.45), 0, TAU);
      gctx.fill();
    }
    gctx.restore();
    if (r > 3.4 * K && Math.random() < 0.07 && y < H - 30 * K) {
      drips.push({ x: x + rnd(-r, r) * 0.4, y: y + r * 0.6, v: rnd(25, 55) * K, len: 0, max: rnd(20, 80) * K, w: rnd(1.2, 2) * K, col, ctx: gctx });
    }
  }

  function bigSplat(x, y, r) {
    for (let i = 0; i < 9; i++) splat(x + rnd(-r, r) * 0.6, y + rnd(-r, r) * 0.6, rnd(0.3, 0.7) * r * 0.45);
    for (let i = 0; i < 22; i++) {
      const a = rnd(0, TAU), d = r * rnd(0.6, 2.2);
      splat(x + Math.cos(a) * d, y + Math.sin(a) * d, rnd(1, 3) * K, Math.cos(a) * 600 * K, Math.sin(a) * 600 * K);
    }
  }

  function gib(x, y, n, speed = 700) {
    for (let i = 0; i < n; i++) {
      const a = rnd(-Math.PI, 0);
      const v = speed * K * rnd(0.3, 1);
      gibs.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, rot: rnd(0, TAU), vr: rnd(-15, 15), s: rnd(2, 4.5) * K, bone: Math.random() < 0.3, rest: 0, trail: 0 });
    }
    if (gibs.length > 300) gibs.splice(0, gibs.length - 300);
  }

  // ---------- ragdolls ----------
  function makeRag(j, vx, vy, color) {
    const pts = j.map(([x, y], i) => ({ x, y, px: x - vx * STEP, py: y - vy * STEP, n: NAMES[i] }));
    const sticks = LINKS.map(([a, b]) => ({ a, b, len: Math.hypot(pts[a].x - pts[b].x, pts[a].y - pts[b].y), broken: false }));
    const r = { pts, sticks, color, char: 0, burn: 0, t: 0, still: 0, floor: true, dead: false };
    rags.push(r);
    if (rags.length > 45) {
      const old = rags.shift();
      drawRag(rctx, old);
    }
    return r;
  }

  function breakStick(r, i, wet = 1) {
    const s = r.sticks[i];
    if (s.broken) return false;
    s.broken = true;
    const keep = s.a === 0 && s.b === 1 ? 1 : s.a;
    const end = s.b;
    for (const pi of [keep, end]) {
      if (wet > 0) bleeders.push({ r, pi, t: 0, dur: rnd(1, 2.4) * wet, rate: 70 * wet });
    }
    const p = r.pts[end];
    if (wet > 0) {
      burst(p.x, p.y, Math.round(22 * wet), 520);
      if (Math.random() < 0.6 * wet) gib(p.x, p.y, rint(1, 3), 500);
    }
    if (env.Sfx) env.Sfx.snap(p.x, wet);
    return true;
  }

  function impulse(r, x, y, vx, vy, radius) {
    for (const p of r.pts) {
      const d = Math.hypot(p.x - x, p.y - y);
      const k = Math.max(0, 1 - d / radius);
      if (k <= 0) continue;
      p.px -= vx * k * STEP;
      p.py -= vy * k * STEP;
    }
  }

  function nearestStick(r, x, y) {
    let best = -1, bd = Infinity;
    r.sticks.forEach((s, i) => {
      if (s.broken) return;
      const a = r.pts[s.a], b = r.pts[s.b];
      const d = segDist(x, y, a.x, a.y, b.x, b.y);
      if (d < bd) { bd = d; best = i; }
    });
    const h = r.pts[0];
    const hd = Math.hypot(h.x - x, h.y - y) - 4.4 * K * B;
    if (hd < bd && !r.sticks[0].broken) return [0, Math.max(0, hd)];
    return [best, bd];
  }

  function segDist(px, py, ax, ay, bx, by) {
    const dx = bx - ax, dy = by - ay;
    const l = dx * dx + dy * dy || 1;
    let t = ((px - ax) * dx + (py - ay) * dy) / l;
    t = t < 0 ? 0 : t > 1 ? 1 : t;
    return Math.hypot(px - (ax + dx * t), py - (ay + dy * t));
  }

  function figDist(f, x, y) {
    const j = pose(f);
    let bd = Math.hypot(j[0][0] - x, j[0][1] - y) - 4.5 * K * f.s;
    for (const [a, b] of LINKS) bd = Math.min(bd, segDist(x, y, j[a][0], j[a][1], j[b][0], j[b][1]));
    return bd;
  }

  function kill(f, o = {}) {
    const i = figs.indexOf(f);
    if (i < 0) return null;
    figs.splice(i, 1);
    if (grabbed && grabbed.f === f) grabbed = null;
    const j = pose(f);
    const r = makeRag(j, f.vx + (o.vx || 0) * 0.3, f.vy + (o.vy || 0) * 0.3, f.color);
    if (o.char) r.char = o.char;
    const at = o.at || j[2];
    if (o.vx || o.vy) impulse(r, at[0], at[1], o.vx || 0, o.vy || 0, o.radius || 30 * K);
    if (o.blood !== 0) burst(at[0], at[1], o.blood || 40, o.bloodSpeed || 650);
    for (let b = 0; b < (o.breaks || 0); b++) {
      const [si] = o.random ? [rint(0, LINKS.length - 1)] : nearestStick(r, at[0] + rnd(-12, 12) * K, at[1] + rnd(-12, 12) * K);
      if (si >= 0) breakStick(r, si, o.wet == null ? 1 : o.wet);
    }
    if (o.gibs) gib(at[0], at[1], o.gibs, o.gibSpeed || 700);
    if (env.Sfx && o.blood !== 0) env.Sfx.splat(at[0], Math.min(1, (o.blood || 40) / 80));
    for (const g of figs) {
      if (Math.abs(g.x - at[0]) < 260 * K && Math.abs(g.y - at[1]) < 200 * K && g.mode !== 'burn' && g.mode !== 'held') panic(g, at[0]);
    }
    return r;
  }

  function panic(f, fx) {
    f.mode = f.mode === 'fall' ? 'fall' : 'panic';
    f.fear = rnd(2.5, 4.5);
    f.fx = fx;
    f.dir = f.x >= fx ? 1 : -1;
    say(f, PANIC, 0.45);
  }

  function splatLanding(f, speed) {
    const r = kill(f, { blood: 70, bloodSpeed: 500, breaks: rint(2, 4), random: true, gibs: rint(3, 7), gibSpeed: 500, vy: -speed * 0.15 });
    bigSplat(f.x, f.y - 4 * K, 14 * K);
    if (env.addTrauma) env.addTrauma(0.15);
    return r;
  }

  // ---------- update ----------
  function updateFig(f, dt) {
    f.t += dt;
    if (f.say) { f.say.t -= dt; if (f.say.t <= 0) f.say = null; }
    if (f.stun > 0) f.stun -= dt;
    if (f.wave > 0) f.wave -= dt;
    if (f.mode === 'held') { f.phase += dt * 8; return; }
    if (f.mode === 'fall') {
      f.phase += dt * 10;
      f.vy += G * dt;
      f.vx *= 1 - 0.25 * dt;
      const nx = f.x + f.vx * dt, ny = f.y + f.vy * dt;
      if (nx < 5 * K || nx > W - 5 * K) {
        if (Math.abs(f.vx) > 1500 * K) {
          f.x = Math.max(5 * K, Math.min(W - 5 * K, nx));
          bigSplat(f.x < W / 2 ? 2 * K : W - 2 * K, f.y - 18 * K, 12 * K);
          kill(f, { blood: 60, breaks: rint(2, 4), random: true, gibs: 4, vx: -f.vx * 0.3 });
          return;
        }
        f.vx = -f.vx * 0.3;
      }
      if (f.vy > 0) {
        const L = landing(nx, f.y, ny);
        if (L || ny >= H) {
          const speed = f.vy;
          f.x = nx;
          f.y = L ? L.y : H;
          f.L = L;
          if (speed > 1350 * K) { splatLanding(f, speed); return; }
          f.vx = 0; f.vy = 0;
          f.mode = f.burn > 0 ? 'burn' : f.fear > 0 ? 'panic' : 'walk';
          if (speed > 650 * K) { f.stun = 0.5; if (env.Sfx) env.Sfx.thud(f.x); }
          return;
        }
      }
      f.x = nx;
      f.y = ny;
      if (f.y > H + 100 * K) kill(f, { blood: 0 });
      return;
    }
    if (!supported(f.L, f.x)) {
      f.mode = 'fall';
      f.vy = 0;
      f.vx = f.dir * f.speed * 0.4;
      say(f, PANIC, 0.4);
      return;
    }
    if (f.burn > 0) {
      f.burn -= dt;
      f.mode = 'burn';
      const j = pose(f);
      for (let i = 0; i < 3; i++) {
        const p = j[rint(0, 10)];
        flame(p[0] + rnd(-3, 3) * K, p[1], rnd(-20, 20) * K, -rnd(60, 140) * K, rnd(10, 20) * K, rnd(0.25, 0.5));
      }
      if (Math.random() < dt * 2) f.dir = -f.dir;
      if (Math.random() < dt * 0.8) say(f, FIRE);
      if (f.burn <= 0) {
        f.color = '#1b1715';
        kill(f, { blood: 0, char: 1, vx: f.dir * 200 * K });
        smoke(f.x, f.y - 20 * K, 6, 40, 2.5);
        return;
      }
    } else if (f.mode === 'panic') {
      f.fear -= dt;
      if (f.fear <= 0) { f.mode = 'walk'; f.think = rnd(0.5, 2); }
    } else {
      f.think -= dt;
      if (f.think <= 0) {
        if (Math.random() < 0.35) { f.mode = 'idle'; f.think = rnd(1, 3); if (Math.random() < 0.25) f.wave = 1.4; }
        else { f.mode = 'walk'; f.think = rnd(1.5, 5); if (Math.random() < 0.5) f.dir = -f.dir; }
        say(f, IDLE, 0.08);
      }
    }
    const mult = f.stun > 0 ? 0 : f.mode === 'walk' ? 1 : f.mode === 'panic' ? 3.2 : f.mode === 'burn' ? 3.8 : 0;
    const spd = f.speed * mult;
    f.x += f.dir * spd * dt;
    f.phase += (dt * spd) / (5.2 * K * f.s);
    const x0 = f.L ? f.L.x0 : 6 * K, x1 = f.L ? f.L.x1 : W - 6 * K;
    if (f.x < x0 || f.x > x1) {
      const jump = f.L && (f.mode === 'panic' || f.mode === 'burn' || Math.random() < 0.25);
      if (jump) {
        f.mode = 'fall';
        f.vx = f.dir * Math.max(spd, 40 * K);
        f.vy = -rnd(80, 220) * K;
      } else {
        f.x = Math.max(x0, Math.min(x1, f.x));
        f.dir = -f.dir;
      }
    }
  }

  function stepRag(r, h) {
    r.t += h;
    let moving = 0;
    for (const p of r.pts) {
      const vx = (p.x - p.px) * 0.996, vy = (p.y - p.py) * 0.996;
      p.px = p.x;
      p.py = p.y;
      p.x += vx;
      p.y += vy + G * h * h;
      moving = Math.max(moving, Math.abs(vx) + Math.abs(vy));
    }
    for (let it = 0; it < 6; it++) {
      for (const s of r.sticks) {
        if (s.broken) continue;
        const a = r.pts[s.a], b = r.pts[s.b];
        const dx = b.x - a.x, dy = b.y - a.y;
        const d = Math.hypot(dx, dy) || 1e-4;
        const diff = ((d - s.len) / d) * 0.5;
        a.x += dx * diff; a.y += dy * diff;
        b.x -= dx * diff; b.y -= dy * diff;
      }
      for (const p of r.pts) {
        const rad = p.n === 'head' ? 4.4 * K * B : 1.4 * K * B;
        if (!r.floor) continue;
        if (p.y > H - rad) {
          const vy = p.y - p.py;
          p.y = H - rad;
          if (vy > 9 * K && it === 0) onImpact(p, vy / STEP);
          p.px = p.x - (p.x - p.px) * 0.55;
          p.py = p.y + vy * 0.2;
        }
        if (p.py <= p.y) {
          for (const L of ledges) {
            if (p.py - rad <= L.y && p.y + 0 > L.y - rad && p.y < L.y + 6 * K && p.x >= L.x0 && p.x <= L.x1 && p.py <= L.y - rad + 0.5 && isSolid(p.x, L.y + 3 * K)) {
              const vy = p.y - p.py;
              p.y = L.y - rad;
              if (vy > 9 * K && it === 0) onImpact(p, vy / STEP);
              p.px = p.x - (p.x - p.px) * 0.55;
              p.py = p.y + vy * 0.2;
              break;
            }
          }
        }
        if (p.x < rad) { p.x = rad; p.px = p.x + (p.x - p.px) * 0.3; }
        if (p.x > W - rad) { p.x = W - rad; p.px = p.x + (p.x - p.px) * 0.3; }
      }
    }
    if (r.burn > 0) {
      r.burn -= h;
      r.char = Math.min(1, r.char + h * 0.5);
      if (Math.random() < 0.5) {
        const p = r.pts[rint(0, 10)];
        flame(p.x, p.y, rnd(-20, 20) * K, -rnd(50, 120) * K, rnd(10, 18) * K, rnd(0.25, 0.45));
      }
    }
    if (moving < 0.15 * K) r.still += h;
    else r.still = 0;
    if (!r.floor && r.pts.every((p) => p.y > H + 200 * K)) r.dead = true;
  }

  function onImpact(p, speed) {
    if (speed > 900 * K && Math.random() < 0.6) {
      splat(p.x, p.y - 2 * K, rnd(2.5, 5) * K, rnd(-200, 200) * K, 0);
      if (env.Sfx) env.Sfx.thud(p.x);
    }
  }

  function update(dt) {
    for (const f of figs.slice()) updateFig(f, dt);
    acc += dt;
    let n = 0;
    while (acc >= STEP && n < 3) {
      acc -= STEP;
      n++;
      for (const r of rags) stepRag(r, STEP);
    }
    if (n === 3) acc = 0;
    for (let i = rags.length - 1; i >= 0; i--) if (rags[i].dead) rags.splice(i, 1);

    for (let i = bleeders.length - 1; i >= 0; i--) {
      const b = bleeders[i];
      b.t += dt;
      if (b.t > b.dur || !rags.includes(b.r)) { bleeders.splice(i, 1); continue; }
      const p = b.r.pts[b.pi];
      const k = 1 - b.t / b.dur;
      const n2 = b.rate * k * dt + Math.random();
      for (let c = 0; c < Math.floor(n2); c++) {
        drops.push({ x: p.x, y: p.y, vx: (p.x - p.px) / STEP + rnd(-90, 90) * K, vy: (p.y - p.py) / STEP - rnd(60, 280) * K * k, r: rnd(0.9, 2.4) * K, life: 0, max: rnd(0.2, 0.6), col: pick(BLOOD) });
      }
    }

    for (let i = drops.length - 1; i >= 0; i--) {
      const d = drops[i];
      d.life += dt;
      d.vy += G * dt;
      d.vx *= 1 - 0.6 * dt;
      d.x += d.vx * dt;
      d.y += d.vy * dt;
      if (d.y >= H - 1) {
        splat(d.x, H - 1 - rnd(0, 2) * K, d.r, d.vx, 0);
        drops.splice(i, 1);
      } else if (d.life >= d.max) {
        splat(d.x, d.y, d.r * 0.9, d.vx * 0.5, d.vy * 0.5);
        drops.splice(i, 1);
      }
    }

    for (let i = gibs.length - 1; i >= 0; i--) {
      const g = gibs[i];
      g.vy += G * dt;
      g.x += g.vx * dt;
      g.y += g.vy * dt;
      g.rot += g.vr * dt;
      g.trail += dt;
      if (g.trail > 0.03 && Math.hypot(g.vx, g.vy) > 100 * K) {
        g.trail = 0;
        splat(g.x, g.y, g.s * 0.3, g.vx * 0.2, g.vy * 0.2);
      }
      if (g.x < 2 * K || g.x > W - 2 * K) g.vx = -g.vx * 0.4;
      if (g.y >= H - g.s * 0.5) {
        g.y = H - g.s * 0.5;
        if (g.vy > 200 * K) splat(g.x, g.y, g.s * 0.6, g.vx, 0);
        g.vy = -g.vy * 0.3;
        g.vx *= 0.6;
        g.vr *= 0.5;
        if (Math.abs(g.vy) < 50 * K) { g.vy = 0; g.rest += dt; g.vx *= 0.8; }
      }
      if (g.rest > 0.4) {
        drawGib(gctx, g);
        gibs.splice(i, 1);
      }
    }
  }

  // ---------- drawing ----------
  function figColor(c, char) {
    return char > 0.5 ? '#1b1715' : c;
  }

  function strokeSkeleton(ctx, j, color, alive, char, broken) {
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    const outline = char > 0.5 ? 'rgba(80,60,40,0.75)' : 'rgba(255,255,255,0.85)';
    for (let pass = 0; pass < 2; pass++) {
      ctx.strokeStyle = pass === 0 ? outline : figColor(color, char);
      ctx.lineWidth = (pass === 0 ? 4.6 : 2.6) * K * B;
      ctx.beginPath();
      LINKS.forEach(([a, b], i) => {
        if (i === 0) return;
        if (broken && broken[i]) return;
        ctx.moveTo(j[a][0], j[a][1]);
        ctx.lineTo(j[b][0], j[b][1]);
      });
      ctx.stroke();
      ctx.fillStyle = pass === 0 ? outline : figColor(color, char);
      ctx.beginPath();
      ctx.arc(j[0][0], j[0][1], (pass === 0 ? 5.4 : 4.4) * K * B, 0, TAU);
      ctx.fill();
    }
    if (!broken && alive) {
      ctx.fillStyle = '#fff';
      ctx.beginPath();
      ctx.arc(j[0][0] + alive * 1.9 * K * B, j[0][1] - 0.9 * K * B, 1 * K * B, 0, TAU);
      ctx.fill();
    }
    if (broken) {
      ctx.fillStyle = '#9b0c0c';
      LINKS.forEach(([a, b], i) => {
        if (!broken[i]) return;
        for (const e of [a, b]) {
          ctx.beginPath();
          ctx.arc(j[e][0], j[e][1], 2.3 * K * B, 0, TAU);
          ctx.fill();
        }
      });
    }
  }

  function drawRag(ctx, r) {
    const j = r.pts.map((p) => [p.x, p.y]);
    const broken = r.sticks.map((s) => s.broken);
    ctx.save();
    strokeSkeleton(ctx, j, r.color, 0, r.char, broken);
    ctx.restore();
  }

  function drawGib(ctx, g) {
    ctx.save();
    ctx.translate(g.x, g.y);
    ctx.rotate(g.rot);
    ctx.fillStyle = '#7a0909';
    ctx.beginPath();
    ctx.ellipse(0, 0, g.s, g.s * 0.65, 0, 0, TAU);
    ctx.fill();
    ctx.fillStyle = '#b31b1b';
    ctx.beginPath();
    ctx.ellipse(-g.s * 0.2, -g.s * 0.15, g.s * 0.5, g.s * 0.3, 0, 0, TAU);
    ctx.fill();
    if (g.bone) {
      ctx.strokeStyle = '#efe6d2';
      ctx.lineWidth = 1.3 * K;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(-g.s * 1.1, 0);
      ctx.lineTo(g.s * 1.1, 0);
      ctx.stroke();
    }
    ctx.restore();
  }

  function drawBubble(ctx, f, j) {
    const a = Math.min(1, f.say.t / 0.3);
    const fs = 12 * K;
    ctx.save();
    ctx.globalAlpha = a;
    ctx.font = `600 ${fs}px "Segoe UI", sans-serif`;
    const tw = ctx.measureText(f.say.text).width;
    const bx = j[0][0] - tw / 2 - 7 * K, by = j[0][1] - 32 * K;
    ctx.fillStyle = 'rgba(255,255,255,0.95)';
    ctx.strokeStyle = 'rgba(0,0,0,0.35)';
    ctx.lineWidth = K;
    ctx.beginPath();
    ctx.roundRect(bx, by, tw + 14 * K, fs + 9 * K, 7 * K);
    ctx.moveTo(j[0][0] - 3 * K, by + fs + 9 * K);
    ctx.lineTo(j[0][0], by + fs + 15 * K);
    ctx.lineTo(j[0][0] + 4 * K, by + fs + 9 * K);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#111';
    ctx.textBaseline = 'middle';
    ctx.fillText(f.say.text, bx + 7 * K, by + (fs + 9 * K) / 2 + 0.5 * K);
    ctx.restore();
  }

  function draw(ctx) {
    for (const g of gibs) drawGib(ctx, g);
    for (const r of rags) drawRag(ctx, r);
    for (const f of figs) {
      const j = pose(f);
      ctx.save();
      ctx.fillStyle = 'rgba(0,0,0,0.25)';
      if (f.mode !== 'fall' && f.mode !== 'held') {
        ctx.beginPath();
        ctx.ellipse(f.x, f.y - 0.5 * K, 8 * K, 1.6 * K, 0, 0, TAU);
        ctx.fill();
      }
      strokeSkeleton(ctx, j, f.color, f.dir, f.burn > 0 ? 0.2 : 0, null);
      ctx.restore();
    }
    ctx.save();
    for (const d of drops) {
      ctx.strokeStyle = d.col;
      ctx.lineWidth = d.r * 1.4;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(d.x, d.y);
      ctx.lineTo(d.x - d.vx * 0.014, d.y - d.vy * 0.014);
      ctx.stroke();
    }
    ctx.restore();
    for (const f of figs) if (f.say) drawBubble(ctx, f, pose(f));
  }

  // ---------- interactions ----------
  function hit(x, y, kind, radius) {
    const rad = radius || 7 * K;
    let any = false;
    for (const f of figs.slice()) {
      if (figDist(f, x, y) > rad) continue;
      any = true;
      if (kind === 'bullet') {
        const j = pose(f);
        const head = Math.hypot(j[0][0] - x, j[0][1] - y) < 8 * K * B;
        const r = kill(f, { at: [x, y], vx: rnd(-350, 350) * K, vy: -rnd(100, 300) * K, blood: 30, breaks: 0 });
        if (head) { breakStick(r, 0, 1.4); burst(x, y, 30, 700); }
        else if (Math.random() < 0.35) { const [si] = nearestStick(r, x, y); if (si >= 0) breakStick(r, si); }
      } else {
        const r = kill(f, { at: [x, y], vx: rnd(-200, 200) * K, vy: 500 * K, blood: 70, breaks: kind === 'stamp' ? 3 : 2, gibs: 4, gibSpeed: 400 });
        bigSplat(x, y, (kind === 'stamp' ? 24 : 14) * K);
        if (r) for (const p of r.pts) { p.py = p.y - 3 * K; }
      }
    }
    for (const r of rags) {
      const [si, d] = nearestStick(r, x, y);
      if (si < 0 || d > rad) continue;
      any = true;
      if (kind === 'bullet') {
        impulse(r, x, y, rnd(-400, 400) * K, -rnd(150, 400) * K, 14 * K);
        blood(x, y, rnd(-300, 300) * K, -300 * K, 14, 1.2, 500 * K);
        if (Math.random() < 0.35 || si === 0) breakStick(r, si);
        if (env.Sfx) env.Sfx.splat(x, 0.25);
      } else {
        impulse(r, x, y, 0, 600 * K, 30 * K);
        breakStick(r, si);
        bigSplat(x, y, 12 * K);
        gib(x, y, 2, 400);
        if (env.Sfx) env.Sfx.splat(x, 0.8);
      }
    }
    return any;
  }

  function cut(x0, y0, x1, y1, kind) {
    const len = Math.hypot(x1 - x0, y1 - y0);
    const n = Math.max(1, Math.ceil(len / (3 * K)));
    const samples = [];
    for (let i = 0; i <= n; i++) samples.push([x0 + ((x1 - x0) * i) / n, y0 + ((y1 - y0) * i) / n]);
    const wet = kind === 'saw' ? 1.3 : 0.25;
    for (const f of figs.slice()) {
      if (samples.some(([x, y]) => figDist(f, x, y) < 6 * K)) {
        kill(f, { at: [x1, y1], blood: kind === 'saw' ? 40 : 6, vx: rnd(-200, 200) * K, vy: -150 * K });
      }
    }
    for (const r of rags) {
      r.sticks.forEach((s, i) => {
        if (s.broken) return;
        const a = r.pts[s.a], b = r.pts[s.b];
        const hitIt = samples.some(([x, y]) => segDist(x, y, a.x, a.y, b.x, b.y) < (i === 0 ? 6 : 5) * K);
        if (!hitIt) return;
        breakStick(r, i, wet);
        if (kind === 'saw') { gib(a.x, a.y, 2, 600); blood(a.x, a.y, rnd(-1, 1), -1, 25, 1.4, 700 * K); }
        else { smoke(a.x, a.y, 1, 20, 1); }
      });
    }
  }

  function blast(x, y, R) {
    for (const f of figs.slice()) {
      const d = Math.hypot(f.x - x, f.y - 18 * K - y);
      if (d > R * 3) { if (d < R * 6) panic(f, x); continue; }
      const k = 1 - d / (R * 3);
      const a = Math.atan2(f.y - 18 * K - y, f.x - x);
      const sp = (500 + 2200 * k) * K;
      const r = kill(f, { at: [f.x, f.y - 15 * K], vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - 400 * K, radius: 60 * K, blood: Math.round(30 + 60 * k), breaks: d < R ? rint(3, 6) : d < R * 2 ? rint(1, 3) : 0, random: true, gibs: d < R * 1.5 ? rint(3, 8) : 0, gibSpeed: 900, char: d < R * 1.3 ? 1 : 0 });
      if (r && d < R * 1.3) r.burn = 1.5;
    }
    for (const r of rags) {
      const c = r.pts[2];
      const d = Math.hypot(c.x - x, c.y - y);
      if (d > R * 3) continue;
      const k = 1 - d / (R * 3);
      const a = Math.atan2(c.y - y, c.x - x);
      const sp = (500 + 2000 * k) * K;
      impulse(r, c.x, c.y, Math.cos(a) * sp, Math.sin(a) * sp - 400 * K, 80 * K);
      if (d < R * 1.5) for (let b = 0; b < rint(1, 3); b++) breakStick(r, rint(0, LINKS.length - 1));
      if (d < R * 1.3) { r.char = 1; r.burn = 1; }
    }
  }

  function burn(x, y, rad) {
    for (const f of figs) {
      if (f.burn <= 0 && figDist(f, x, y) < rad) {
        f.burn = rnd(2.4, 3.4);
        f.mode = f.mode === 'fall' || f.mode === 'held' ? f.mode : 'burn';
        f.dir = f.x >= x ? 1 : -1;
        say(f, FIRE);
        if (env.Sfx) env.Sfx.ignite(f.x);
      }
    }
    for (const r of rags) {
      if (r.burn <= 0 && r.char < 1 && r.pts.some((p) => Math.hypot(p.x - x, p.y - y) < rad)) {
        r.burn = 2.5;
        if (env.Sfx) env.Sfx.ignite(x);
      }
    }
  }

  function paint(x, y, rad, col) {
    for (const f of figs) if (figDist(f, x, y) < rad) f.color = col;
    for (const r of rags) if (r.pts.some((p) => Math.hypot(p.x - x, p.y - y) < rad)) r.color = col;
  }

  function crush(x, y, rad, vy) {
    if (vy < 300 * K) return;
    for (const f of figs.slice()) {
      if (Math.abs(f.x - x) < rad && f.y - 36 * K * f.s < y + rad * 0.5 && f.y > y - rad * 0.2) {
        kill(f, { at: [f.x, f.y - 15 * K], vy: vy * 0.6, blood: 60, breaks: rint(2, 4), random: true, gibs: 4, gibSpeed: 400 });
        bigSplat(f.x, f.y - 14 * K, 12 * K);
      }
    }
  }

  function fear(x, y, R) {
    for (const f of figs) {
      if (f.mode === 'burn' || f.mode === 'held' || f.mode === 'fall') continue;
      if (Math.hypot(f.x - x, f.y - y) < R) panic(f, x);
    }
  }

  function shatter() {
    for (const f of figs.slice()) kill(f, { blood: 10 });
    for (const r of rags) r.floor = false;
    grabbed = null;
  }

  function reset() {
    figs.length = 0;
    rags.length = 0;
    drops.length = 0;
    gibs.length = 0;
    bleeders.length = 0;
    grabbed = null;
  }

  function grab(x, y) {
    let best = null, bd = 14 * K;
    for (const f of figs) {
      const d = figDist(f, x, y);
      if (d < bd) { bd = d; best = { f }; }
    }
    for (const r of rags) {
      r.pts.forEach((p, pi) => {
        const d = Math.hypot(p.x - x, p.y - y);
        if (d < bd) { bd = d; best = { r, pi }; }
      });
    }
    if (!best) return false;
    grabbed = best;
    if (best.f) {
      best.f.mode = 'held';
      say(best.f, ['hey!', 'put me down!', 'wheee', 'let go!', 'uh oh'], 0.7);
    }
    if (env.Sfx) env.Sfx.click();
    return true;
  }

  function drag(x, y, vx, vy) {
    if (!grabbed) return;
    if (grabbed.f) {
      const f = grabbed.f;
      if (!figs.includes(f)) { grabbed = null; return; }
      f.x = x;
      f.y = y + 36 * K * f.s;
      f.vx = vx;
      f.vy = vy;
      if (vx > 40 * K) f.dir = 1; else if (vx < -40 * K) f.dir = -1;
    } else {
      if (!rags.includes(grabbed.r)) { grabbed = null; return; }
      const p = grabbed.r.pts[grabbed.pi];
      p.x = x;
      p.y = y;
      p.px = x - vx * STEP;
      p.py = y - vy * STEP;
    }
  }

  function release(vx, vy) {
    if (!grabbed) return;
    const cap = 4200 * K;
    const cvx = Math.max(-cap, Math.min(cap, vx)), cvy = Math.max(-cap, Math.min(cap, vy));
    if (grabbed.f) {
      const f = grabbed.f;
      f.mode = 'fall';
      f.vx = cvx;
      f.vy = cvy;
      f.L = null;
      if (Math.hypot(cvx, cvy) > 1200 * K) say(f, ['AAAAAA', 'nooooo', 'wheee!'], 0.8);
    } else {
      const p = grabbed.r.pts[grabbed.pi];
      p.px = p.x - cvx * STEP;
      p.py = p.y - cvy * STEP;
    }
    grabbed = null;
  }

  return {
    spawn, update, draw, hit, cut, blast, burn, paint, crush, fear, shatter, reset, grab, drag, release,
    isGrabbing: () => !!grabbed,
    drawToRubble: () => { for (const r of rags) drawRag(rctx, r); for (const g of gibs) drawGib(gctx, g); },
    counts: () => ({ alive: figs.length, rags: rags.length, drops: drops.length, gibs: gibs.length }),
    figs, rags,
  };
}
