// Континент: карта высот из 2D-шума Перлина с радиальным затуханием, 2–3 прибрежных острова
// и поле расстояний до берега (sdf < 0 — суша, sdf > 0 — море, в пикселях мира).
const N = 513;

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
function chamfer(mask, target) {
  const d = Float32Array.from(mask, v => (v === target ? 0 : 1e6));
  const pass = (from, to, s) => {
    for (let y = from; y !== to; y += s) {
      for (let x = from; x !== to; x += s) {
        const i = y * N + x;
        const px = x - s >= 0 && x - s < N, py = y - s >= 0 && y - s < N;
        if (px) d[i] = Math.min(d[i], d[i - s] + 1);
        if (py) {
          d[i] = Math.min(d[i], d[i - s * N] + 1);
          if (px) d[i] = Math.min(d[i], d[i - s * N - s] + 1.414);
          if (x + s >= 0 && x + s < N) d[i] = Math.min(d[i], d[i - s * N + s] + 1.414);
        }
      }
    }
  };
  pass(0, N, 1);
  pass(N - 1, -1, -1);
  return d;
}

function largest(mask) {
  const seen = new Uint8Array(N * N);
  let best = [];
  for (let s = 0; s < N * N; s++) {
    if (!mask[s] || seen[s]) continue;
    const list = [s];
    seen[s] = 1;
    for (let k = 0; k < list.length; k++) {
      const i = list[k], x = i % N;
      for (const j of [x > 0 ? i - 1 : -1, x < N - 1 ? i + 1 : -1, i - N, i + N]) {
        if (j >= 0 && j < N * N && mask[j] && !seen[j]) { seen[j] = 1; list.push(j); }
      }
    }
    if (list.length > best.length) best = list;
  }
  const out = new Uint8Array(N * N);
  for (const i of best) out[i] = 1;
  return out;
}

export function makeLand(W, rand) {
  const noise = perlin(rand), step = W / (N - 1);
  const fbm = (x, y) => noise(x, y) + 0.5 * noise(x * 2.1 + 5, y * 2.1) + 0.25 * noise(x * 4.3, y * 4.3 + 9) + 0.12 * noise(x * 9, y * 9);
  const h = new Float32Array(N * N);
  for (let j = 0; j < N; j++) {
    for (let i = 0; i < N; i++) {
      const x = i * step, y = j * step, u = x / W * 2 - 1, v = y / W * 2 - 1;
      const wu = u + 0.16 * fbm(u * 2 + 11, v * 2), wv = v + 0.16 * fbm(u * 2, v * 2 + 23);
      const edge = Math.min(x, y, W - x, W - y);
      h[j * N + i] = 1 - Math.hypot(wu, wv) * 1.05 + 0.62 * fbm(u * 2.3 + 3, v * 2.3 + 7)
        - Math.max(0, (270 - edge) / 130) ** 2;
    }
  }
  // уровень моря подбирается так, чтобы суша занимала около 46% мира
  const sorted = Float32Array.from(h).sort();
  const level = sorted[Math.floor(N * N * 0.54)];
  const land = largest(Uint8Array.from(h, v => (v > level ? 1 : 0)));
  // 2–3 прибрежных островка
  const far = chamfer(land, 1);
  const islets = [], want = 2 + (rand() < 0.5 ? 1 : 0);
  for (let t = 0; t < 20000 && islets.length < want; t++) {
    const x = 170 + rand() * (W - 340), y = 170 + rand() * (W - 340), r = 24 + rand() * 22;
    const d = far[Math.round(y / step) * N + Math.round(x / step)] * step;
    if (d < r * 1.35 + 18 || d > r * 1.35 + 80 || islets.some(q => Math.hypot(q.x - x, q.y - y) < 260)) continue;
    islets.push({ x, y, r });
  }
  for (const q of islets) {
    for (let j = 0; j < N; j++) {
      for (let i = 0; i < N; i++) {
        const dx = i * step - q.x, dy = j * step - q.y;
        if (Math.hypot(dx, dy) < q.r * (1 + 0.7 * fbm(i / 11, j / 11) * 0.8)) land[j * N + i] = 1;
      }
    }
  }
  const toLand = chamfer(land, 1), toSea = chamfer(land, 0);
  const raw = Float32Array.from(land, (v, i) => (v ? -(toSea[i] - 0.5) : toLand[i] - 0.5) * step);
  const sdf = new Float32Array(N * N);                       // лёгкое сглаживание береговой линии
  for (let j = 0; j < N; j++) {
    for (let i = 0; i < N; i++) {
      let s = 0, c = 0;
      for (let b = -1; b <= 1; b++) for (let a = -1; a <= 1; a++) {
        if (i + a >= 0 && j + b >= 0 && i + a < N && j + b < N) { s += raw[(j + b) * N + i + a]; c++; }
      }
      sdf[j * N + i] = s / c;
    }
  }
  const dist = (x, y) => {
    if (x < 0 || y < 0 || x > W || y > W) return 200;
    const fx = Math.min(N - 1.001, x / step), fy = Math.min(N - 1.001, y / step);
    const i = fx | 0, j = fy | 0, u = fx - i, v = fy - j, k = j * N + i;
    return (sdf[k] * (1 - u) + sdf[k + 1] * u) * (1 - v) + (sdf[k + N] * (1 - u) + sdf[k + N + 1] * u) * v;
  };
  return { size: N, step, sdf, dist, islets: islets.length };
}

// пляж: песок вдоль всего берега
export function paintBeach(ctx, land, W) {
  const n = land.size, cv = document.createElement('canvas');
  cv.width = cv.height = n;
  const c = cv.getContext('2d'), img = c.createImageData(n, n);
  for (let i = 0; i < n * n; i++) {
    const d = land.sdf[i];
    if (d < -26) continue;
    const wet = d > -6, a = Math.min(1, (d + 26) / 10);
    const grain = ((i * 7919) % 13) - 6;
    img.data.set(wet ? [190 + grain, 166 + grain, 108, 255] : [226 + grain, 204 + grain, 142, 255 * a], i * 4);
  }
  c.putImageData(img, 0, 0);
  ctx.drawImage(cv, -land.step / 2, -land.step / 2, W + land.step, W + land.step);
}

// байты для текстуры моря: 128 + расстояние до берега
export function seaBytes(land) {
  return Uint8Array.from(land.sdf, d => Math.max(0, Math.min(255, Math.round(128 + d))));
}
