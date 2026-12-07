const Stub = new Proxy(function () {}, { get: (t, k) => (k === 'createImageData' ? (w, h) => ({ data: new Uint8ClampedArray(w * h * 4) }) : k === 'getTransform' ? () => ({ a: 2 }) : Stub), apply: () => Stub, set: () => true });
globalThis.document = { createElement() { const c = { width: 0, height: 0 }; c.getContext = () => Stub; return c; } };
const { generateMap, foundRoads } = await import('../map.js');
const S = await import('../strategy.js');
for (const seed of (process.argv[2] ? [Number(process.argv[2])] : [1, 2, 42, 777])) {
  let t0 = performance.now(); const m = generateMap(seed, 2); const tGen = Math.round(performance.now() - t0);
  const st = S.createStrategy(seed, m.provinces, m.canSettle);
  let pt = null; for (let k = 0; k < 20000 && !pt; k++) { const x = Math.random() * 8192, y = Math.random() * 8192; if (m.canSettle(x, y)) pt = { x, y }; }
  S.pickCapital(st, pt);
  const caps = st.countries.map(c => [c.x, c.y]);
  t0 = performance.now(); const roads = foundRoads(m, caps); const tRoad = Math.round(performance.now() - t0);
  // 1. ни одна точка дороги не в море, между материками нет дорог
  const comp = c => m.nav.comp[m.nav.cellOf(c[0], c[1])];
  let sea = 0; for (const l of roads.lines) for (const p of l.pts) if (m.T.dist(p[0], p[1]) > -2) sea++;
  let cross = 0; for (const r of roads) if (r.a !== r.b && comp(caps[r.a]) !== comp(caps[r.b])) cross++;
  // 2. мосты: не больше одного на реку в радиусе 140
  const br = roads.lines.flatMap(l => l.bridges); let dup = 0;
  for (let i = 0; i < br.length; i++) for (let j = i + 1; j < br.length; j++) if (br[i].ri === br[j].ri && Math.hypot(br[i].x - br[j].x, br[i].y - br[j].y) < 140) dup++;
  // 3. связность: столицы одного материка связаны сетью
  const groups = roads.groups.map(g => g.length);
  const conts = new Set(caps.map(comp)).size;
  console.log(`seed ${seed}: gen ${tGen}ms, roads ${tRoad}ms, стран ${caps.length}, материков с столицами ${conts}, групп ${groups.join('/')}, маршрутов ${roads.filter(r => r.a !== r.b).length}, рек ${m.water.rivers.length}, озёр ${m.water.lakes.length}, мостов ${br.length}, дублей<140 ${dup}, точек в море ${sea}, дорог между материками ${cross}`);
}
