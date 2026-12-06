const Stub = new Proxy(function () {}, { get: (t, k) => (k === 'createImageData' ? (w, h) => ({ data: new Uint8ClampedArray(w * h * 4) }) : Stub), apply: () => Stub, set: () => true });
globalThis.document = { createElement() { const c = { width: 0, height: 0 }; c.getContext = () => Stub; return c; } };
const { generateMap, CHUNK_SPAN } = await import('../map.js');
for (const seed of [1, 2, 42]) {
  let t0 = performance.now(); const m = generateMap(seed, 2); const tGen = Math.round(performance.now() - t0);
  const a = generateMap(seed, 2);
  const same = JSON.stringify(m.treesFor(m.chunks[100]).slice(0, 20)) === JSON.stringify(a.treesFor(a.chunks[100]).slice(0, 20));
  // деревья: не зависят от рамки (шва между плитками нет)
  const t = m.chunks[120]; const whole = m.treesIn(t.x, t.y, t.x + 512, t.y + 512).length;
  const parts = m.treesIn(t.x, t.y, t.x + 256, t.y + 512).length + m.treesIn(t.x + 256, t.y, t.x + 512, t.y + 512).length;
  t0 = performance.now(); let trees = 0; for (const c of m.chunks) trees += m.treesFor(c).length; const tTrees = Math.round(performance.now() - t0);
  t0 = performance.now(); m.paintTile(m.chunks[120]); const tPaint = Math.round(performance.now() - t0);
  t0 = performance.now(); m.paintOverview(); const tOv = Math.round(performance.now() - t0);
  let hab = 0, bad = 0; for (let k = 0; k < 2000; k++) { const x = Math.random() * 8192, y = Math.random() * 8192; if (m.canSettle(x, y)) { hab++; const h = m.T.heightAt(x, y); if (h < .42 || h >= .7 || m.T.dist(x, y) > -60) bad++; } }
  console.log(`seed ${seed}: gen ${tGen}ms, детерминизм ${same}, деревьев ${trees} (все плитки ${tTrees}ms), tile ${tPaint}ms, overview ${tOv}ms, шов ${whole}=${parts}, canSettle ${hab}/2000 нарушений ${bad}, habitable comps ${m.nav.sizes.filter(s => s >= 300).length}`);
}
