// Дороги между столицами: остовное дерево + 2–3 перекрёстных звена, поиск пути в обход воды,
// сплайн Катмулла–Рома с лёгким шумом, деревянные мосты через реки. Узкий грунтовый тракт.
import { strokeLine } from './water.js';

const CELL = 8;
export const ROAD_W = 9;

export function makeNav(W, land, water) {
  const n = W / CELL, pass = new Uint8Array(n * n), river = new Uint8Array(n * n);
  for (let j = 0; j < n; j++) {
    for (let i = 0; i < n; i++) {
      const x = (i + 0.5) * CELL, y = (j + 0.5) * CELL;
      pass[j * n + i] = land.dist(x, y) < -9 && !water.nearLake(x, y, 10) ? 1 : 0;
    }
  }
  for (const rv of water.rivers) {
    rv.pts.forEach((p, k) => {
      const r = rv.w[k] + 5;
      for (let y = p[1] - r; y <= p[1] + r; y += CELL / 2) {
        for (let x = p[0] - r; x <= p[0] + r; x += CELL / 2) {
          const i = (x / CELL) | 0, j = (y / CELL) | 0;
          if (i >= 0 && j >= 0 && i < n && j < n) river[j * n + i] = 1;
        }
      }
    });
  }
  // главный материк: самая большая связная область проходимых клеток
  const comp = new Int32Array(n * n);
  let main = 0, size = 0, id = 0;
  for (let s = 0; s < n * n; s++) {
    if (!pass[s] || comp[s]) continue;
    comp[s] = ++id;
    const list = [s];
    for (let k = 0; k < list.length; k++) {
      const c = list[k], x = c % n;
      for (const q of [x > 0 ? c - 1 : -1, x < n - 1 ? c + 1 : -1, c - n, c + n]) {
        if (q >= 0 && q < n * n && pass[q] && !comp[q]) { comp[q] = id; list.push(q); }
      }
    }
    if (list.length > size) { size = list.length; main = id; }
  }
  const cellOf = (x, y) => Math.min(n - 1, Math.max(0, (y / CELL) | 0)) * n + Math.min(n - 1, Math.max(0, (x / CELL) | 0));
  const canSettle = (x, y) => comp[cellOf(x, y)] === main && land.dist(x, y) < -24 && !water.nearWater(x, y, 16);
  const inMain = (x, y) => comp[cellOf(x, y)] === main;   // клетка главного материка
  return { n, pass, river, cellOf, canSettle, inMain, road: new Uint8Array(n * n) };
}

function astar(nav, from, to, cost) {
  const { n } = nav, g = new Float64Array(n * n).fill(Infinity), prev = new Int32Array(n * n).fill(-1);
  const heap = [[0, from]];
  const push = e => {
    let i = heap.push(e) - 1;
    while (i > 0) { const p = (i - 1) >> 1; if (heap[p][0] <= e[0]) break; heap[i] = heap[p]; i = p; }
    heap[i] = e;
  };
  const pop = () => {
    const top = heap[0], e = heap.pop();
    if (heap.length) {
      let i = 0;
      for (;;) {
        let c = 2 * i + 1;
        if (c >= heap.length) break;
        if (c + 1 < heap.length && heap[c + 1][0] < heap[c][0]) c++;
        if (heap[c][0] >= e[0]) break;
        heap[i] = heap[c]; i = c;
      }
      heap[i] = e;
    }
    return top;
  };
  g[from] = 0;
  const tx = to % n, ty = (to / n) | 0, done = new Uint8Array(n * n);
  while (heap.length) {
    const c = pop()[1];
    if (c === to) break;
    if (done[c]) continue;
    done[c] = 1;
    const x = c % n, y = (c / n) | 0;
    for (let b = -1; b <= 1; b++) for (let a = -1; a <= 1; a++) {
      const i = x + a, j = y + b, q = j * n + i;
      if ((!a && !b) || i < 0 || j < 0 || i >= n || j >= n || !nav.pass[q]) continue;
      const v = g[c] + Math.hypot(a, b) * cost(q, i, j);
      if (v < g[q]) { g[q] = v; prev[q] = c; push([v + Math.hypot(i - tx, j - ty) * 0.6, q]); }
    }
  }
  if (!Number.isFinite(g[to])) return null;
  const out = [to];
  while (out[0] !== from) out.unshift(prev[out[0]]);
  return out;
}

const cr = (a, b, c, d, t) => 0.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t * t * t);
function spline(P) {
  const out = [];
  for (let i = 0; i + 1 < P.length; i++) {
    const a = P[Math.max(0, i - 1)], b = P[i], c = P[i + 1], d = P[Math.min(P.length - 1, i + 2)];
    const m = Math.max(2, Math.ceil(Math.hypot(c[0] - b[0], c[1] - b[1]) / 6));
    for (let k = 0; k < m; k++) out.push([cr(a[0], b[0], c[0], d[0], k / m), cr(a[1], b[1], c[1], d[1], k / m)]);
  }
  out.push(P[P.length - 1]);
  return out;
}

function riverHit(rivers, p) {
  for (let r = 0; r < rivers.length; r++) {
    const rv = rivers[r], bb = rv.bb;
    if (p[0] < bb[0] || p[1] < bb[1] || p[0] > bb[2] || p[1] > bb[3]) continue;
    for (let k = 0; k + 1 < rv.pts.length; k++) {
      const a = rv.pts[k], b = rv.pts[k + 1], dx = b[0] - a[0], dy = b[1] - a[1];
      const t = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / (dx * dx + dy * dy || 1)));
      const hw = (rv.w[k] + rv.w[k + 1]) / 2;
      if (Math.hypot(p[0] - a[0] - dx * t, p[1] - a[1] - dy * t) <= hw + 1.5) return { r, hw, ang: Math.atan2(dy, dx) };
    }
  }
  return null;
}

function bridgesOf(pts, rivers) {
  const out = [];
  let run = [];
  const flush = () => {
    if (!run.length) return;
    const m = run[run.length >> 1], i = m.i;
    const a = pts[Math.max(0, i - 4)], b = pts[Math.min(pts.length - 1, i + 4)];
    let ang = Math.atan2(b[1] - a[1], b[0] - a[0]);
    // мост лежит поперёк русла, с небольшим подворотом по ходу дороги
    let nrm = m.hit.ang + Math.PI / 2;
    if (Math.cos(ang - nrm) < 0) nrm += Math.PI;
    const diff = Math.atan2(Math.sin(ang - nrm), Math.cos(ang - nrm));
    ang = nrm + Math.max(-0.35, Math.min(0.35, diff));
    const span = Math.hypot(pts[run[run.length - 1].i][0] - pts[run[0].i][0], pts[run[run.length - 1].i][1] - pts[run[0].i][1]);
    out.push({ x: pts[i][0], y: pts[i][1], ang, ri: m.hit.r, len: Math.max(m.hit.hw + 10, Math.min(30, span / 2 + 6)) });
    run = [];
  };
  pts.forEach((p, i) => { const hit = riverHit(rivers, p); if (hit) run.push({ i, hit }); else flush(); });
  flush();
  return out;
}

// дорога начинается и кончается у внешнего конца деревянного моста замка (под центром замка ей не место)
const GATE = 66;
const gateOf = c => [c[0], c[1] + GATE];

export function planRoads(nav, caps, { land, water, noise, forestAt }) {
  const d = (a, b) => Math.hypot(caps[a][0] - caps[b][0], caps[a][1] - caps[b][1]);
  const links = [], inTree = [0];
  while (inTree.length < caps.length) {                    // остовное дерево (Прим)
    let best = null;
    for (const a of inTree) for (let b = 0; b < caps.length; b++) {
      if (!inTree.includes(b) && (!best || d(a, b) < d(best[0], best[1]))) best = [a, b];
    }
    links.push(best);
    inTree.push(best[1]);
  }
  const rest = [];
  for (let a = 0; a < caps.length; a++) for (let b = a + 1; b < caps.length; b++) {
    if (!links.some(([p, q]) => (p === a && q === b) || (p === b && q === a))) rest.push([a, b]);
  }
  rest.sort((p, q) => d(...p) - d(...q));
  links.push(...rest.slice(0, caps.length > 6 ? 3 : 2));   // перекрёстные тракты

  const roads = [];
  for (const [a, b] of links) {
    const path = astar(nav, nav.cellOf(...caps[a]), nav.cellOf(...caps[b]), (q, i, j) => {
      const x = i * CELL, y = j * CELL;
      let c = 1 + 2.2 * noise(x / 70, y / 70) + 0.4 * forestAt(x, y);
      if (land.dist(x, y) > -30) c += 1.5;
      if (nav.river[q]) c += 9;
      return nav.road[q] ? 0.6 : c;
    });
    if (!path) continue;
    for (const q of path) nav.road[q] = 1;
    const cellXY = q => [(q % nav.n + 0.5) * CELL, ((q / nav.n | 0) + 0.5) * CELL];
    const inner = path.filter(q => { const [x, y] = cellXY(q); return Math.hypot(x - caps[a][0], y - caps[a][1]) > 84 && Math.hypot(x - caps[b][0], y - caps[b][1]) > 84; });
    let pts = null;
    for (const [every, jit] of [[7, 9], [5, 4], [3, 0], [1, 0]]) {
      const ctrl = [gateOf(caps[a])];
      for (let k = every; k < inner.length - every / 2; k += every) {
        const x = (inner[k] % nav.n + 0.5) * CELL, y = (((inner[k] / nav.n) | 0) + 0.5) * CELL;
        ctrl.push([x + (noise(x / 23, y / 23) - 0.5) * 2 * jit, y + (noise(y / 23 + 9, x / 23) - 0.5) * 2 * jit]);
      }
      ctrl.push(gateOf(caps[b]));
      pts = spline(ctrl);
      if (pts.every(p => land.dist(p[0], p[1]) < -2 && !water.nearLake(p[0], p[1], 2))) break;
    }
    const xs = pts.map(p => p[0]), ys = pts.map(p => p[1]);
    roads.push({
      a, b, pts, w: ROAD_W, hw: 8, bridges: bridgesOf(pts, water.rivers),
      bb: [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)],
    });
  }
  return roads;
}

const offset = (pts, d) => pts.map((p, i) => {
  const q = pts[Math.min(i + 1, pts.length - 1)], o = pts[Math.max(i - 1, 0)];
  const dx = q[0] - o[0], dy = q[1] - o[1], l = Math.hypot(dx, dy) || 1;
  return [p[0] - dy / l * d, p[1] + dx / l * d];
});

export function drawRoads(ctx, roads, rand) {
  ctx.lineCap = ctx.lineJoin = 'round';
  // слои идут сразу по всем дорогам, поэтому слияния и развилки без швов
  for (const [k, col] of [[2.1, 'rgba(40,34,20,0.30)'], [1.55, 'rgba(40,30,18,0.5)'], [1.18, '#2b2014'], [1, '#4a3b2a'], [0.74, '#54432f'], [0.4, '#5c4a34']]) {
    for (const r of roads) strokeLine(ctx, r.pts, r.w * k, col);
  }
  for (const r of roads) {
    for (const s of [-1, 1]) strokeLine(ctx, offset(r.pts, s * r.w * 0.23), 0.9, 'rgba(24,16,10,0.75)');   // колеи
    r.pts.forEach((p, i) => {
      if (i % 2) return;
      const x = p[0] + (rand() - 0.5) * r.w * 0.8, y = p[1] + (rand() - 0.5) * r.w * 0.8;
      ctx.fillStyle = rand() < 0.5 ? '#6a6658' : '#3e3424';
      ctx.beginPath(); ctx.arc(x, y, 0.5 + rand() * 0.8, 0, 7); ctx.fill();
      if (rand() < 0.7) {                                    // трава, наползающая на обочину
        const side = rand() < 0.5 ? -1 : 1, q = offset(r.pts.slice(Math.max(0, i - 1), i + 2), side * r.w * 0.66)[i ? 1 : 0];
        ctx.strokeStyle = rand() < 0.5 ? '#243a18' : '#3a5026'; ctx.lineWidth = 0.9;
        ctx.beginPath(); ctx.moveTo(q[0] - 2, q[1] - 2.5); ctx.lineTo(q[0], q[1]); ctx.lineTo(q[0] + 2, q[1] - 3); ctx.stroke();
      }
    });
  }
  const drawn = [];
  for (const r of roads) for (const b of r.bridges) {
    if (drawn.some(o => o.ri === b.ri && Math.hypot(o.x - b.x, o.y - b.y) < 28)) continue;
    drawn.push(b);
    const L = b.len, h = r.w / 2 + 2.5;
    ctx.save();
    ctx.translate(b.x, b.y);
    ctx.rotate(b.ang);
    ctx.fillStyle = 'rgba(8,30,50,0.4)'; ctx.fillRect(-L, -h + 3, L * 2, h * 2 + 1);
    ctx.fillStyle = '#1e130a'; ctx.fillRect(-L, -h, L * 2, h * 2);
    for (let x = -L + 0.6, k = 0; x < L - 2; x += 3.4, k++) { ctx.fillStyle = k % 2 ? '#523825' : '#3E2A1C'; ctx.fillRect(x, -h + 1, 2.7, h * 2 - 2); }
    for (const s of [-1, 1]) {
      ctx.fillStyle = '#5c3f20'; ctx.fillRect(-L - 1, s * h - 1, L * 2 + 2, 2);
      ctx.fillStyle = '#2f1f0e';
      for (let x = -L; x <= L + 0.1; x += L / 2) ctx.fillRect(x - 1.4, s * h - 1.8, 2.8, 3.6);
    }
    ctx.restore();
  }
}

// ответвление к новой постройке: ближайшая точка любой дороги, путь с лёгким изгибом (детерминированный по координатам)
export function branchFor(roads, x, y) {
  let best = null, bd = Infinity;
  for (const r of roads) for (const p of r.pts) { const d = Math.hypot(p[0] - x, p[1] - y); if (d < bd) { bd = d; best = p; } }
  return bd > 26 && bd < 900 ? best : null;
}
export function drawBranch(ctx, from, to) {
  const L = Math.hypot(to[0] - from[0], to[1] - from[1]) || 1;
  const h = Math.abs(Math.sin(from[0] * 12.9898 + from[1] * 78.233) * 43758.5453) % 1;
  const mx = (from[0] + to[0]) / 2 - (to[1] - from[1]) / L * (h - 0.5) * L * 0.3;
  const my = (from[1] + to[1]) / 2 + (to[0] - from[0]) / L * (h - 0.5) * L * 0.3;
  const pts = spline([from, [mx, my], to]);
  const w = ROAD_W * 0.62;
  ctx.lineCap = ctx.lineJoin = 'round';
  for (const [k, col] of [[2.1, 'rgba(40,34,20,0.30)'], [1.55, 'rgba(40,30,18,0.5)'], [1.18, '#2b2014'], [1, '#4a3b2a'], [0.74, '#54432f'], [0.4, '#5c4a34']]) strokeLine(ctx, pts, w * k, col);
  for (const s of [-1, 1]) strokeLine(ctx, offset(pts, s * w * 0.23), 0.8, 'rgba(24,16,10,0.75)');   // колеи
}
