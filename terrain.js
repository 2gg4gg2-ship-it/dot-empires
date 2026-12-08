// Ландшафт мира: карта высот h (0..1) с domain warping, влажность и поле расстояний до берега.
// Данные лёгкие (Float32Array), сам мир целиком определяется seed. Графики здесь нет.
// Уровни: океан < 0.25 < отмель < 0.36 (берег) < песок < 0.41 < равнины 0.42–0.70 < предгорья < 0.72 горы.
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };

export const LV = { DEEP: 0.25, SEA: 0.36, SAND: 0.41, PLAIN_MIN: 0.42, PLAIN_MAX: 0.70, MOUNT: 0.72 };
// доля мира по рангу -> высота: фиксирует доли биомов (суша 38%, горы 7%)
const RANK = [[0, 0], [0.45, 0.25], [0.62, 0.36], [0.65, 0.41], [0.93, 0.72], [1, 1]];

function perlin(rand) {
  const P = new Uint8Array(512), base = [...Array(256).keys()];
  for (let i = 255; i > 0; i--) { const j = (rand() * (i + 1)) | 0; [base[i], base[j]] = [base[j], base[i]]; }
  for (let i = 0; i < 512; i++) P[i] = base[i & 255];
  const g = (h, x, y) => ((h & 1) ? -x : x) + ((h & 2) ? -y : y);
  const f = t => t * t * t * (t * (t * 6 - 15) + 10);
  return (x, y) => {
    const X = Math.floor(x) & 255, Y = Math.floor(y) & 255;
    x -= Math.floor(x); y -= Math.floor(y);
    const u = f(x), v = f(y), A = P[X] + Y, B = P[X + 1] + Y;
    const a = g(P[A], x, y), b = g(P[B], x - 1, y), c = g(P[A + 1], x, y - 1), d = g(P[B + 1], x - 1, y - 1);
    return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
  };
}

// расстояние (в клетках) до ближайшей клетки, где mask == target
export function chamfer(mask, target, n) {
  const d = new Float32Array(mask.length);
  for (let i = 0; i < d.length; i++) d[i] = mask[i] === target ? 0 : 1e6;
  const pass = (from, to, s) => {
    for (let y = from; y !== to; y += s) {
      for (let x = from; x !== to; x += s) {
        const i = y * n + x, px = x - s >= 0 && x - s < n, py = y - s >= 0 && y - s < n;
        if (px) d[i] = Math.min(d[i], d[i - s] + 1);
        if (py) {
          d[i] = Math.min(d[i], d[i - s * n] + 1);
          if (px) d[i] = Math.min(d[i], d[i - s * n - s] + 1.414);
          if (x + s >= 0 && x + s < n) d[i] = Math.min(d[i], d[i - s * n + s] + 1.414);
        }
      }
    }
  };
  pass(0, n, 1);
  pass(n - 1, -1, -1);
  return d;
}

export function makeTerrain(W, rand) {
  const N = 1025, step = W / (N - 1), CN = 513;
  const nA = perlin(rand), nB = perlin(rand), nC = perlin(rand), nM = perlin(rand);
  const fbm = (n, x, y, o) => {
    let s = 0, a = 1, f = 1, t = 0;
    for (let i = 0; i < o; i++) { s += a * n(x * f + i * 5.3, y * f + i * 1.7); t += a; a *= 0.5; f *= 2.03; }
    return s / t;
  };

  // 2–3 материка, между ними проливы; во втором материке внутреннее море
  const k = 2 + (rand() < 0.5 ? 1 : 0), cs = [];
  for (let t = 0; t < 500 && cs.length < k; t++) {
    const c = { x: 0.2 + rand() * 0.6, y: 0.2 + rand() * 0.6, r: 0.14 + rand() * 0.05, sx: 0.85 + rand() * 0.3 };
    if (cs.every(o => Math.hypot(o.x - c.x, o.y - c.y) > 0.52)) cs.push(c);
  }
  if (cs.length < 2) cs.splice(0, cs.length, { x: 0.3, y: 0.3, r: 0.22, sx: 1 }, { x: 0.72, y: 0.7, r: 0.22, sx: 1 });
  const host = cs[cs.length - 1];
  const inner = { x: host.x + (rand() - 0.5) * host.r * 0.6, y: host.y + (rand() - 0.5) * host.r * 0.6, r: host.r * 0.3 };

  // грубая сетка 513x513: вся тяжёлая часть (искажение координат, материки, хребты)
  const coarse = new Float32Array(CN * CN), ridgeF = new Float32Array(CN * CN);
  for (let j = 0; j < CN; j++) {
    for (let i = 0; i < CN; i++) {
      const u = i / (CN - 1), v = j / (CN - 1);
      const wx = u + 0.10 * fbm(nA, u * 2.5 + 11, v * 2.5, 3), wy = v + 0.10 * fbm(nB, u * 2.5, v * 2.5 + 23, 3);
      let c = -1;
      for (const o of cs) {
        const dx = (wx - o.x) / o.sx, dy = (wy - o.y) * o.sx;
        c = Math.max(c, 1 - (dx * dx + dy * dy) / (o.r * o.r));
      }
      const dd = Math.hypot(wx - inner.x, wy - inner.y) / inner.r;
      const e = Math.min(u, v, 1 - u, 1 - v) * W, fall = Math.pow(Math.max(0, (700 - e) / 700), 2) * 1.4;
      let r = c + 0.5 * fbm(nC, u * 6, v * 6, 4) - 0.6 * Math.exp(-dd * dd) - fall;
      r += 3.2 * Math.max(0, fbm(nA, u * 11 + 3, v * 11 + 9, 2) - 0.12);                       // архипелаги
      const rf = fbm(nM, u * 7, v * 7, 3);
      ridgeF[j * CN + i] = rf;                                                                 // линия rf = 0 — гребень хребта
      r += 0.45 * (1 - clamp(Math.abs(rf) * 2.6, 0, 1)) * smooth(0.15, 0.7, c);   // хребты
      coarse[j * CN + i] = r;
    }
  }
  const raw = new Float32Array(N * N);
  let lo = Infinity, hi = -Infinity;
  for (let j = 0; j < N; j++) {
    const cj = j >> 1, fy = (j & 1) * 0.5, cj2 = Math.min(CN - 1, cj + 1);
    for (let i = 0; i < N; i++) {
      const ci = i >> 1, fx = (i & 1) * 0.5, ci2 = Math.min(CN - 1, ci + 1);
      const a = coarse[cj * CN + ci], b = coarse[cj * CN + ci2], c = coarse[cj2 * CN + ci], d = coarse[cj2 * CN + ci2];
      const v = (a + (b - a) * fx) * (1 - fy) + (c + (d - c) * fx) * fy + 0.06 * fbm(nB, i * step / 110, j * step / 110, 2);   // мелкие заливы и мысы
      raw[j * N + i] = v;
      if (v < lo) lo = v;
      if (v > hi) hi = v;
    }
  }

  // ранг -> высота (гистограмма): доли биомов заданы жёстко
  const BINS = 4096, hist = new Float64Array(BINS);
  const bin = v => Math.min(BINS - 1, ((v - lo) / (hi - lo) * BINS) | 0);
  for (const v of raw) hist[bin(v)]++;
  const cum = new Float64Array(BINS + 1);
  for (let b = 0; b < BINS; b++) cum[b + 1] = cum[b] + hist[b];
  const total = N * N, h = new Float32Array(N * N);
  const rankH = r => {
    let s = 1;
    while (s < RANK.length - 1 && RANK[s][0] < r) s++;
    const [r0, h0] = RANK[s - 1], [r1, h1] = RANK[s];
    return h0 + (h1 - h0) * clamp((r - r0) / (r1 - r0), 0, 1);
  };
  const hLo = new Float32Array(BINS), hHi = new Float32Array(BINS);   // высота на краях корзины; внутри линейно
  for (let b = 0; b < BINS; b++) { hLo[b] = rankH(cum[b] / total); hHi[b] = rankH(cum[b + 1] / total); }
  for (let q = 0; q < h.length; q++) {
    const b = bin(raw[q]), f = clamp(((raw[q] - lo) / (hi - lo) * BINS) - b, 0, 1);
    h[q] = hLo[b] + (hHi[b] - hLo[b]) * f;
  }

  // мелкие островки-крошки (менее 12 клеток) убираем
  const seen = new Uint8Array(N * N);
  for (let s = 0; s < N * N; s++) {
    if (seen[s] || h[s] < LV.SEA) continue;
    const list = [s]; seen[s] = 1;
    for (let q = 0; q < list.length; q++) {
      const i = list[q], x = i % N;
      if (x > 0 && !seen[i - 1] && h[i - 1] >= LV.SEA) { seen[i - 1] = 1; list.push(i - 1); }
      if (x < N - 1 && !seen[i + 1] && h[i + 1] >= LV.SEA) { seen[i + 1] = 1; list.push(i + 1); }
      if (i >= N && !seen[i - N] && h[i - N] >= LV.SEA) { seen[i - N] = 1; list.push(i - N); }
      if (i < N * N - N && !seen[i + N] && h[i + N] >= LV.SEA) { seen[i + N] = 1; list.push(i + N); }
    }
    if (list.length < 12) for (const i of list) h[i] = LV.SEA - 0.02;
  }

  // расстояние до берега, px: < 0 суша, > 0 море
  const land = new Uint8Array(N * N);
  for (let i = 0; i < land.length; i++) land[i] = h[i] >= LV.SEA ? 1 : 0;
  const toLand = chamfer(land, 1, N), toSea = chamfer(land, 0, N);
  const rawD = new Float32Array(N * N);
  for (let i = 0; i < rawD.length; i++) rawD[i] = (land[i] ? -(toSea[i] - 0.5) : toLand[i] - 0.5) * step;
  const tmp = new Float32Array(N * N), sdf = new Float32Array(N * N);       // лёгкое сглаживание берега: блюр 3x3
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    const q = j * N + i, a = i > 0 ? rawD[q - 1] : rawD[q], b = i < N - 1 ? rawD[q + 1] : rawD[q];
    tmp[q] = (a + rawD[q] + b) / 3;
  }
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    const q = j * N + i, a = j > 0 ? tmp[q - N] : tmp[q], b = j < N - 1 ? tmp[q + N] : tmp[q];
    sdf[q] = (a + tmp[q] + b) / 3;
  }

  // влажность: крупный шум, сетка 257x257
  const MN = 257, mst = W / (MN - 1), moist = new Float32Array(MN * MN);
  for (let j = 0; j < MN; j++) for (let i = 0; i < MN; i++) moist[j * MN + i] = clamp(0.5 + 0.9 * fbm(nC, i * mst / 1300 + 40, j * mst / 1300 + 7, 3), 0, 1);

  const samp = (a, n, st, x, y) => {
    const fx = clamp(x / st, 0, n - 1.001), fy = clamp(y / st, 0, n - 1.001);
    const i = fx | 0, j = fy | 0, u = fx - i, v = fy - j, q = j * n + i;
    return (a[q] * (1 - u) + a[q + 1] * u) * (1 - v) + (a[q + n] * (1 - u) + a[q + n + 1] * u) * v;
  };
  const heightAt = (x, y) => samp(h, N, step, x, y);
  const moistAt = (x, y) => samp(moist, MN, mst, x, y);
  const dist = (x, y) => (x < 0 || y < 0 || x > W || y > W ? 200 : samp(sdf, N, step, x, y));
  // плотность леса: 0.52 <= h < 0.72 в зонах высокой влажности
  const forestAt = (x, y) => {
    const hh = heightAt(x, y);
    if (hh < 0.52 || hh >= LV.MOUNT) return 0;
    return smooth(0.52, 0.56, hh) * (1 - smooth(0.69, 0.72, hh)) * smooth(0.44, 0.62, moistAt(x, y));
  };
  // Высота, расстояние до берега, влажность и плотность леса за ОДИН проход: индексы и веса высоты и берега общие
  // (сетки h и sdf одинаковы), поэтому цвет земли и расстановка деревьев берут 4 величины вместо 7–8 отдельных выборок.
  // Результаты совпадают с heightAt/dist/moistAt/forestAt до последнего бита. Объект o переиспользуется (без аллокаций).
  const fieldsAt = (x, y, o) => {
    const fx = clamp(x / step, 0, N - 1.001), fy = clamp(y / step, 0, N - 1.001);
    const i = fx | 0, j = fy | 0, u = fx - i, v = fy - j, q = j * N + i, u1 = 1 - u, v1 = 1 - v;
    const hh = (h[q] * u1 + h[q + 1] * u) * v1 + (h[q + N] * u1 + h[q + N + 1] * u) * v;
    o.h = hh;
    o.d = (x < 0 || y < 0 || x > W || y > W) ? 200 : (sdf[q] * u1 + sdf[q + 1] * u) * v1 + (sdf[q + N] * u1 + sdf[q + N + 1] * u) * v;
    const m = moistAt(x, y);
    o.m = m;
    o.f = (hh < 0.52 || hh >= LV.MOUNT) ? 0 : smooth(0.52, 0.56, hh) * (1 - smooth(0.69, 0.72, hh)) * smooth(0.44, 0.62, m);
    return o;
  };
  const buildable = (x, y) => { const hh = heightAt(x, y); return hh >= LV.PLAIN_MIN && hh < LV.PLAIN_MAX && dist(x, y) < -6; };
  return {
    W, N, step, h, sdf, cs, ridge: { f: ridgeF, n: CN, step: W / (CN - 1) }, heightAt, moistAt, dist, forestAt, fieldsAt, buildable,
    settleOk: (x, y) => buildable(x, y) && dist(x, y) <= -60,
    walkable: (x, y) => heightAt(x, y) < LV.MOUNT,
    treeOk: (x, y, r) => { const hh = heightAt(x, y); return hh >= LV.PLAIN_MIN && hh < LV.MOUNT && dist(x, y) < -(r + 6); },
    seaBytes: () => { const o = new Uint8Array(sdf.length); for (let i = 0; i < o.length; i++) o[i] = clamp(Math.round(128 + sdf[i]), 0, 255); return o; },
  };
}
