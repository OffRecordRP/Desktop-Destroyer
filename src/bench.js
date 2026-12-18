(() => {
  const q = new URLSearchParams(location.search);
  if (!q.has('bench')) return;
  const view = document.getElementById('view');
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const ev = (type, x, y, button = 0, buttons = 1) =>
    view.dispatchEvent(new PointerEvent(type, { clientX: x, clientY: y, button, buttons, pointerId: 1, bubbles: true, isPrimary: true, pointerType: 'mouse' }));
  const key = (k) => window.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true }));
  const click = async (x, y, b = 0) => { ev('pointermove', x, y, -1, 0); ev('pointerdown', x, y, b); await wait(20); ev('pointerup', x, y, b, 0); };
  const pct = (a, p) => { const s = [...a].sort((x, y) => x - y); return s[Math.min(s.length - 1, Math.floor(s.length * p))] || 0; };

  async function run() {
    while (!window.Wreck) await wait(50);
    await wait(500);
    const W = window.Wreck;
    const cw = innerWidth, ch = innerHeight;
    W.profStart();
    key('p');
    for (let i = 0; i < 6; i++) await click(cw * (0.15 + i * 0.13), ch * 0.3, 2);
    key('8');
    await click(cw * 0.3, ch * 0.4);
    await click(cw * 0.7, ch * 0.5);
    await wait(1500);
    key('2');
    ev('pointermove', cw * 0.2, ch * 0.6, -1, 0);
    ev('pointerdown', cw * 0.2, ch * 0.6);
    for (let i = 0; i < 150; i++) { ev('pointermove', cw * (0.2 + 0.6 * (i / 150)), ch * (0.6 + 0.3 * Math.sin(i / 9)), -1, 1); await wait(16); }
    ev('pointerup', cw * 0.8, ch * 0.6, 0, 0);
    key('3');
    ev('pointerdown', cw * 0.5, ch * 0.5);
    for (let i = 0; i < 120; i++) { ev('pointermove', cw * (0.45 + 0.1 * Math.sin(i / 10)), ch * 0.5, -1, 1); await wait(16); }
    ev('pointerup', cw * 0.5, ch * 0.5, 0, 0);
    key('9');
    for (let i = 0; i < 5; i++) await click(cw * (0.15 + i * 0.17), ch * (0.4 + (i % 2) * 0.3));
    await wait(5000);
    const rows = W.profStop();
    const keys = [...new Set(rows.flatMap((r) => Object.keys(r)))].filter((k) => k !== 'particles' && k !== 'debris');
    const out = { frames: rows.length, size: W.size() };
    for (const k of keys) {
      const v = rows.map((r) => r[k] || 0);
      out[k] = { avg: +(v.reduce((a, b) => a + b, 0) / v.length).toFixed(2), p95: +pct(v, 0.95).toFixed(2), max: +Math.max(...v).toFixed(1) };
    }
    out.maxParticles = Math.max(...rows.map((r) => r.particles));
    out.maxDebris = Math.max(...rows.map((r) => r.debris));
    out.worst = [...rows].sort((a, b) => b.interval - a.interval).slice(0, 6).map((r) => Object.fromEntries(Object.entries(r).map(([k, v]) => [k, +(+v).toFixed(1)])));
    out.worstCpu = [...rows].sort((a, b) => b.total - a.total).slice(0, 4).map((r) => Object.fromEntries(Object.entries(r).map(([k, v]) => [k, +(+v).toFixed(1)])));
    host.log(`BENCH ${JSON.stringify(out)}`);
    host.quit(0);
  }
  run().catch((e) => { host.log(`BENCH CRASH ${e.stack}`); host.quit(1); });
})();
