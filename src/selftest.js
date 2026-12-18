(() => {
  const q0 = new URLSearchParams(location.search);
  if (!q0.has('selftest') || q0.has('bench')) return;

  const errors = [];
  const fails = [];
  window.addEventListener('error', (e) => errors.push(`${e.message} @${e.lineno}`));
  window.addEventListener('unhandledrejection', (e) => errors.push(String(e.reason)));

  const view = document.getElementById('view');
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const ev = (type, x, y, button = 0, buttons = 1) =>
    view.dispatchEvent(new PointerEvent(type, { clientX: x, clientY: y, button, buttons, pointerId: 1, bubbles: true, isPrimary: true, pointerType: 'mouse' }));
  const move = (x, y) => ev('pointermove', x, y, -1, 0);
  const down = (x, y, b = 0) => ev('pointerdown', x, y, b);
  const up = (x, y, b = 0) => ev('pointerup', x, y, b, 0);
  const key = (k) => window.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true }));
  let peak = 0;
  setInterval(() => { peak = Math.max(peak, Sfx.peak()); }, 20);
  const snap = (n) => {
    host.log(`audio peak before ${n}: ${peak.toFixed(3)}`);
    if (!n.startsWith('00') && !n.startsWith('18')) check(peak > 0.02 && peak < 1.05, `sound present and not clipping (${n})`);
    peak = 0;
    return host.snap(n);
  };
  const check = (cond, msg) => { if (!cond) fails.push(msg); host.log(`${cond ? 'ok  ' : 'FAIL'} ${msg}`); };

  async function click(x, y, b = 0) {
    move(x, y);
    down(x, y, b);
    await wait(30);
    up(x, y, b);
  }

  async function drag(points, ms) {
    const [sx, sy] = points[0];
    move(sx, sy);
    down(sx, sy);
    const steps = Math.max(2, Math.round(ms / 16));
    for (let i = 1; i <= steps; i++) {
      const f = (i / steps) * (points.length - 1);
      const a = Math.min(points.length - 2, Math.floor(f));
      const t = f - a;
      const x = points[a][0] + (points[a + 1][0] - points[a][0]) * t;
      const y = points[a][1] + (points[a + 1][1] - points[a][1]) * t;
      move(x, y);
      await wait(16);
    }
    const [ex, ey] = points[points.length - 1];
    up(ex, ey);
  }

  async function run() {
    while (!window.Wreck) await wait(50);
    await wait(400);
    const W = window.Wreck;
    host.log(`size ${JSON.stringify(W.size())}`);
    move(960, 540);
    await snap('00_clean');

    key('1');
    await click(700, 300);
    await click(1300, 250);
    for (let i = 0; i < 4; i++) { await click(1500, 700); await wait(120); }
    await wait(90);
    await snap('01_hammer');
    check(W.alphaAt(1500, 700) === 0, 'hammer punched a hole after repeated hits');
    await wait(1500);

    key('2');
    await drag([[400, 600], [700, 560], [900, 650]], 1300);
    await snap('02_gun_firing_end');
    check(W.counts().shells > 0, 'gun ejected shells');
    await wait(2600);
    await snap('03_gun_settled');
    if (W.counts().shells) host.log(JSON.stringify(W.shellDump()));
    check(W.counts().shells === 0, 'shells settled and baked to the floor');
    check(W.rubbleAlphaAt !== undefined, 'rubble layer readable');

    key('3');
    move(1200, 450);
    down(1200, 450);
    for (let i = 0; i < 120; i++) { move(1200 + Math.sin(i / 10) * 40, 450 + Math.cos(i / 13) * 25); await wait(16); }
    await snap('04_flame_burning');
    up(1200, 450);
    check(W.counts().embers > 0, 'flamethrower burned through');
    await wait(1200);
    await snap('05_flame_after');

    key('4');
    await drag([[250, 250], [500, 320], [620, 480], [560, 700]], 1400);
    move(560, 700);
    await snap('06_saw_after');
    check(W.alphaAt(500, 320) === 0, 'chainsaw cut through');

    key('5');
    move(1000, 800);
    down(1000, 800);
    for (let i = 0; i <= 60; i++) { move(1000 + i * 8, 800 - Math.sin(i / 8) * 60); await wait(16); }
    await snap('07_laser_firing');
    up(1480, 800);
    await wait(400);
    await snap('08_laser_after');

    key('6');
    await drag([[1400, 150], [1700, 180], [1750, 320]], 1500);
    view.dispatchEvent(new WheelEvent('wheel', { deltaY: 100 }));
    check(W.sprayColor() === 1, 'wheel changes spray colour');
    await drag([[1450, 380], [1700, 400]], 1200);
    await wait(1500);
    await snap('09_spray');

    key('7');
    await click(900, 180);
    await click(300, 850);
    move(1100, 950);
    await wait(50);
    await snap('10_stamp');


    key('p');
    host.log(`ledges ${W.ledges()} ${JSON.stringify(W.ledgeList().slice(0, 12))}`);
    await click(700, 60);
    await click(1000, 60);
    await click(1250, 60);
    await click(1400, 480);
    await click(300, 950, 2);
    await wait(2500);
    host.log(`figs ${JSON.stringify(W.figs())}`);
    await snap('19_people_walking');
    check(W.people().alive >= 8, 'people spawned and alive');
    if (W.fake) check(W.figs().some(([, y, m]) => Math.abs(y - 130) < 12 && m !== 'fall'), 'someone is standing on the window top edge');
    else check(W.figs().some(([, y, m]) => y < 1070 && m !== 'fall'), 'someone is standing on a ledge of the real desktop');

    const onFloor = () => W.figs().filter(([, y, m]) => y > 1070 && m !== 'held');
    let f = onFloor()[0];
    key('2');
    if (f) {
      const near = () => W.figs().filter(([, y]) => y > 1070).sort((p, q) => Math.abs(p[0] - f[0]) - Math.abs(q[0] - f[0]))[0];
      move(f[0], f[1] - 25);
      down(f[0], f[1] - 25);
      for (let i = 0; i < 30; i++) {
        const n = near();
        if (n) move(n[0], n[1] - 25);
        await wait(16);
      }
      up(f[0], f[1] - 25);
    }
    await wait(80);
    await snap('20_people_shot');
    check(W.people().rags >= 1, 'gunfire turned a person into a ragdoll');

    f = onFloor()[0];
    key('4');
    if (f) await drag([[f[0] - 30, f[1] - 40], [f[0] + 10, f[1] - 10], [f[0] + 30, f[1] + 5]], 500);
    await wait(150);
    await snap('21_people_saw');

    f = onFloor()[0];
    key('3');
    if (f) { move(f[0], f[1] - 15); down(f[0], f[1] - 15); await wait(300); up(f[0], f[1] - 15); }
    await wait(900);
    await snap('22_people_burning');

    key('p');
    const top = W.figs().filter(([, y, m]) => y < 1070 && m !== 'fall')[0] || W.figs()[0];
    const ragsBefore = W.people().rags;
    const aliveBefore = W.people().alive;
    if (top) {
      move(top[0], top[1] - 30);
      down(top[0], top[1] - 30);
      for (let i = 1; i <= 12; i++) { move(top[0] + i * 6, top[1] - 30 - i * 30); await wait(16); }
      for (let i = 1; i <= 4; i++) { move(top[0] + 72 + i * 60, top[1] - 390 + i * 120); await wait(16); }
      up(top[0] + 312, top[1] + 90);
    }
    await wait(1500);
    await snap('23_people_thrown');
    check(!top || (W.people().rags > ragsBefore && W.people().alive < aliveBefore), 'a hard throw kills the person');
    await wait(2500);
    key('8');
    await click(800, 420);
    await click(820, 430);
    await wait(5000);
    await snap('11_termites');
    check(W.counts().termites > 0, 'termites alive');

    key('9');
    await click(600, 500);
    await click(1100, 650, 2);
    await wait(1700);
    await snap('12_bomb_timed');
    check(W.alphaAt(600, 500) === 0, 'timed charge blew a hole');
    key(' ');
    await wait(140);
    await snap('13_bomb_remote_blast');
    check(W.counts().debris > 0, 'explosion made debris');
    await wait(4500);
    await snap('14_bomb_settled');
    host.log(JSON.stringify(W.debrisDump()));
    check(W.counts().debris === 0, 'debris came to rest and baked');

    key('s');
    await wait(800);
    check(!!W.lastSaved(), `screenshot saved: ${W.lastSaved()}`);

    key('0');
    await click(960, 500);
    await wait(300);
    await snap('15_shatter_crazed');
    await wait(1200);
    await snap('16_shatter_falling');
    await wait(3500);
    await snap('17_shatter_done');
    check(W.counts().debris === 0, 'shatter pieces fell away');

    key('r');
    await wait(700);
    await snap('18_reset');
    check(W.alphaAt(600, 500) === 255 && W.alphaAt(1500, 700) === 255, 'reset restored the desktop');

    check(Sfx.loaded() === 24, `all 24 recorded sound groups loaded (${Sfx.loaded()})`);
    check(Sfx.fellBack().length === 0, `every sound played a recording, none fell back (${Sfx.fellBack().join(',')})`);
    check(errors.length === 0, `no script errors ${errors.join(' | ')}`);
    host.log(fails.length ? `SELFTEST FAIL ${fails.length}` : 'SELFTEST PASS');
    key('Escape');
  }

  run().catch((e) => {
    host.log(`SELFTEST CRASH ${e && e.stack}`);
    host.quit(1);
  });
})();
