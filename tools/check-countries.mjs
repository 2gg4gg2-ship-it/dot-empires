const Stub = new Proxy(function () {}, { get: (t, k) => (k === 'createImageData' ? (w, h) => ({ data: new Uint8ClampedArray(w * h * 4) }) : Stub), apply: () => Stub, set: () => true });
globalThis.document = { createElement() { const c = { width: 0, height: 0 }; c.getContext = () => Stub; return c; } };
const { generateMap } = await import('../map.js');
const S = await import('../strategy.js');
const { createCamera } = await import('../camera.js');
const cam = createCamera(8192, 8192); cam.setView(390, 844); cam.setInsets(118, 90); cam.fit();
console.log('minScale 390x844:', cam.scale.toFixed(4), 'центр y', Math.round(cam.y));
let allOk = true;
for (const seed of [1, 2, 3, 42, 777, 12345]) {
  const m = generateMap(seed, 2), st = S.createStrategy(seed, m.provinces, m.canSettle);
  let pt = null; for (let k = 0; k < 5000 && !pt; k++) { const x = Math.random() * 8192, y = Math.random() * 8192; if (m.canSettle(x, y)) pt = { x, y }; }
  const bad = S.pickCapital(st, { x: 10, y: 10 }); // вода
  S.pickCapital(st, pt);
  let minD = Infinity; for (let a = 0; a < st.countries.length; a++) for (let b = a + 1; b < st.countries.length; b++) minD = Math.min(minD, Math.hypot(st.countries[a].x - st.countries[b].x, st.countries[a].y - st.countries[b].y));
  const conts = new Set(st.countries.map(c => m.nav.comp[m.nav.cellOf(c.x, c.y)])).size;
  const okC = st.countries.every(c => m.canSettle(c.x, c.y));
  const t0 = performance.now(); for (let i = 0; i < 40; i++) S.tick(st, 2.6, null); const tt = Math.round(performance.now() - t0);
  console.log(`seed ${seed}: стран ${st.countries.length}, вода отвергнута ${!bad}, мин.дистанция ${Math.round(minD)}, суш ${conts}, все валидны ${okC}, 40 дней ${tt}ms`);
  if (st.countries.length < 10 || minD < 1500 || bad || !okC) allOk = false;
}
console.log(allOk ? 'ВСЕ ПРОВЕРКИ ОК' : 'ЕСТЬ ПРОБЛЕМЫ');
