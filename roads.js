// Дороги между столицами. Правила:
//  1. Столицы группируются по суше (flood-fill, ID материка). Дороги строятся ТОЛЬКО внутри одной группы:
//     между островами и материками, разделёнными морем, дорог и мостов через пролив нет.
//  2. В группе: остовное дерево (Прим) + 1–2 дополнительных маршрута между ближайшими соседями (кольцевые тракты).
//  3. Маршрут — A* по сетке 8x8 только по суше (река — дорогой переход, второй мост ближе BRIDGE_GAP = 140 px к готовому запрещён,
//     поэтому тракты сливаются в один мост), затем релаксация графа и сглаживание Чайкина.
//  4. На каждом пересечении с рекой ровно один деревянный мост поперёк русла, с перилами.
//  5. Рисование в два прохода (lineCap = 'round'): сначала обводка всех дорог, затем заливка и колея. Тёмных перемычек на перекрёстках нет.
import { strokeLine, densify } from './water.js';
import { ROAD_W, PATH_W, CASTLE_W, K3 } from './scale.js';

export { ROAD_W };
const CELL = 8;
const ROAD_COST = 0.25;          // по уже проложенному тракту идти дёшево: дороги сливаются
export const BRIDGE_GAP = 150;   // ближе этого второй мост через ту же реку не строится (тракты сливаются)
const U = ROAD_W / 2.4;          // масштаб деталей дороги относительно прежней ширины (5)
const RS = ROAD_W / 9;           // масштаб мелких деталей дороги

// ---------- замки и постройки как препятствия (всё в единицах мира при BUILDING_SCALE = 0.6) ----------
export const CASTLE_HALF = 108 * CASTLE_W / 256;          // от центра замка до частокола (61: частокол 122 px)
export const BRIDGE_END = 116 * CASTLE_W / 256;           // внешний край подъёмного моста у южных ворот (65.7)
export const CASTLE_ZONE = CASTLE_HALF + 22;              // запретный прямоугольник: частокол + 22
export const EXIT_LEN = 20;                               // прямой выход из ворот строго вниз: 20 px
export const ROAD_WIDE = 25;                              // тракты держатся от стен ещё дальше (кроме южного выхода)
export const TREE_GAP = 32;                               // деревья не ближе этого к полотну
export const BUILD_ZONE = 60;                             // круг-препятствие вокруг постройки (радиус спрайта 54 + запас)
export const PAD = { rx: 8.2 * K3 * 2, ry: 5.8 * K3 * 2, dy: 1.2 * K3 * 2 };   // земляная площадка ×2: ~105 x 74 px

export const gateOf = c => [c[0], c[1] + BRIDGE_END];
export const exitOf = c => [c[0], c[1] + BRIDGE_END + EXIT_LEN];
export const inCastleZone = (c, x, y, grow = 0) => Math.abs(x - c[0]) < CASTLE_ZONE + grow && Math.abs(y - c[1]) < CASTLE_ZONE + grow;

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };

// выталкивает точку из запретного прямоугольника замка на ближайшую сторону
function pushOut(p, caps) {
  for (const c of caps) {
    if (!inCastleZone(c, p[0], p[1])) continue;
    const dx = p[0] - c[0], dy = p[1] - c[1], Z = CASTLE_ZONE + 0.3;
    if (Math.abs(dx) > Math.abs(dy)) return [c[0] + Math.sign(dx || 1) * Z, p[1]];
    return [p[0], c[1] + Math.sign(dy || 1) * Z];
  }
  return p;
}
// точки ломаной не дальше step друг от друга
function resample(pts, step) {
  const out = [pts[0]];
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1], b = pts[i], n = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / step));
    for (let k = 1; k <= n; k++) out.push([a[0] + (b[0] - a[0]) * k / n, a[1] + (b[1] - a[1]) * k / n]);
  }
  return out;
}
const straight = c => resample([gateOf(c), exitOf(c)], 3);

// зона, куда не заходят тракты: сверху и с боков шире, снизу — до конца прямого выхода из ворот
const SIDE = CASTLE_ZONE + ROAD_WIDE, SOUTH = BRIDGE_END + EXIT_LEN - 0.5;
const CORNER = 50;                     // углы зоны скруглены, чтобы тракт огибал замок дугой
const MIDY = (SOUTH - SIDE) / 2, HALFH = (SOUTH + SIDE) / 2;
// расстояние до границы зоны (меньше нуля — внутри) и направление наружу
function zoneGap(c, x, y) {
  const dx = x - c[0], dy = y - c[1] - MIDY, qx = Math.abs(dx) - (SIDE - CORNER), qy = Math.abs(dy) - (HALFH - CORNER);
  if (qx > 0 && qy > 0) { const l = Math.hypot(qx, qy); return [l - CORNER, Math.sign(dx) * qx / l, Math.sign(dy) * qy / l]; }
  return qx > qy ? [qx - CORNER, Math.sign(dx || 1), 0] : [qy - CORNER, 0, Math.sign(dy || 1)];
}
export const inRoadZone = (c, x, y, grow = 0) => zoneGap(c, x, y)[0] < grow;
function pushRoad(p, caps) {
  for (const c of caps) {
    const [d, nx, ny] = zoneGap(c, p[0], p[1]);
    if (d < 0) return [p[0] + nx * (0.3 - d), p[1] + ny * (0.3 - d)];
  }
  return p;
}
// скругление углов (Чайкин), первая и последняя точки остаются на месте
function chaikin(line, times = 2) {
  for (let k = 0; k < times; k++) {
    if (line.length < 3) break;
    const out = [line[0]];
    for (let i = 0; i + 1 < line.length; i++) {
      const p = line[i], q = line[i + 1];
      if (i) out.push([p[0] * 0.75 + q[0] * 0.25, p[1] * 0.75 + q[1] * 0.25]);
      if (i + 2 < line.length) out.push([p[0] * 0.25 + q[0] * 0.75, p[1] * 0.25 + q[1] * 0.75]);
    }
    out.push(line[line.length - 1]);
    line = out;
  }
  return line;
}
const boundsOf = pts => { let a = 1e9, b = 1e9, c = -1e9, d = -1e9; for (const p of pts) { if (p[0] < a) a = p[0]; if (p[1] < b) b = p[1]; if (p[0] > c) c = p[0]; if (p[1] > d) d = p[1]; } return [a, b, c, d]; };

// ---------- реки и мосты ----------
function riverHit(rivers, p) {
  for (let r = 0; r < rivers.length; r++) {
    const rv = rivers[r], bb = rv.bb;
    if (p[0] < bb[0] || p[1] < bb[1] || p[0] > bb[2] || p[1] > bb[3]) continue;
    for (let k = 0; k + 1 < rv.pts.length; k++) {
      const a = rv.pts[k], b = rv.pts[k + 1];
      if (p[0] < Math.min(a[0], b[0]) - 40 || p[0] > Math.max(a[0], b[0]) + 40 || p[1] < Math.min(a[1], b[1]) - 40 || p[1] > Math.max(a[1], b[1]) + 40) continue;
      const dx = b[0] - a[0], dy = b[1] - a[1];
      const t = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / (dx * dx + dy * dy || 1)));
      const hw = (rv.w[k] + rv.w[k + 1]) / 2;
      if (Math.hypot(p[0] - a[0] - dx * t, p[1] - a[1] - dy * t) <= hw + 1.5) return { r, hw, ang: Math.atan2(dy, dx) };
    }
  }
  return null;
}

// по одному мосту на каждый переход через реку; мост лежит строго поперёк русла
function bridgesOf(pts, rivers) {
  const out = [];
  let run = [];
  const flush = () => {
    if (!run.length) return;
    const m = run[run.length >> 1], i = m.i;
    const a = pts[Math.max(0, i - 4)], b = pts[Math.min(pts.length - 1, i + 4)];
    const dir = Math.atan2(b[1] - a[1], b[0] - a[0]);
    let ang = m.hit.ang + Math.PI / 2;                                   // перпендикуляр к течению
    if (Math.cos(dir - ang) < 0) ang += Math.PI;
    const span = Math.hypot(pts[run[run.length - 1].i][0] - pts[run[0].i][0], pts[run[run.length - 1].i][1] - pts[run[0].i][1]);
    const hw = Math.max(...run.map(q => q.hit.hw));
    out.push({ x: pts[i][0], y: pts[i][1], ang, ri: m.hit.r, len: Math.max(hw + 3 * U, Math.min(30 * U, span / 2 + 2 * U)), hw });
    run = [];
  };
  pts.forEach((p, i) => { const hit = riverHit(rivers, p); if (hit) run.push({ i, hit }); else flush(); });
  flush();
  return out;
}

// дорога подходит к мосту прямо: отрезок вдоль оси моста длиной в настил плюс по 3U с каждой стороны
function straighten(pts, b) {
  const R = b.len + 3 * U, d = [Math.cos(b.ang), Math.sin(b.ang)];
  let i0 = -1, i1 = -1;
  for (let i = 0; i < pts.length; i++) if (Math.hypot(pts[i][0] - b.x, pts[i][1] - b.y) < R) { if (i0 < 0) i0 = i; i1 = i; }
  if (i0 < 0 || i0 === 0 || i1 === pts.length - 1) return;                // у самого края цепочки (замок, развилка) не трогаем
  const fwd = (pts[i1][0] - pts[i0][0]) * d[0] + (pts[i1][1] - pts[i0][1]) * d[1] >= 0, s = fwd ? 1 : -1;
  const seg = resample([[b.x - d[0] * R * s, b.y - d[1] * R * s], [b.x + d[0] * R * s, b.y + d[1] * R * s]], 3);
  pts.splice(i0, i1 - i0 + 1, ...seg);
}

// ---------- A* по сетке: бинарная куча на типизированных массивах ----------
function makeSearch(n) {
  const N = n * n, g = new Float32Array(N), prev = new Int32Array(N), done = new Uint8Array(N);
  let hk = new Float64Array(1 << 16), hv = new Int32Array(1 << 16), hs = 0;
  const push = (k, v) => {
    if (hs === hk.length) { const a = new Float64Array(hs * 2), b = new Int32Array(hs * 2); a.set(hk); b.set(hv); hk = a; hv = b; }
    let i = hs++;
    while (i > 0) { const p = (i - 1) >> 1; if (hk[p] <= k) break; hk[i] = hk[p]; hv[i] = hv[p]; i = p; }
    hk[i] = k; hv[i] = v;
  };
  const pop = () => {
    const top = hv[0], k = hk[--hs], v = hv[hs];
    if (hs) {
      let i = 0;
      for (;;) {
        let c = 2 * i + 1;
        if (c >= hs) break;
        if (c + 1 < hs && hk[c + 1] < hk[c]) c++;
        if (hk[c] >= k) break;
        hk[i] = hk[c]; hv[i] = hv[c]; i = c;
      }
      hk[i] = k; hv[i] = v;
    }
    return top;
  };
  return (from, to, passable, cost, noDiag) => {
    g.fill(Infinity); prev.fill(-1); done.fill(0); hs = 0;
    g[from] = 0; push(0, from);
    const tx = to % n, ty = (to / n) | 0;
    while (hs) {
      const c = pop();
      if (c === to) break;
      if (done[c]) continue;
      done[c] = 1;
      const x = c % n, y = (c / n) | 0;
      for (let b = -1; b <= 1; b++) for (let a = -1; a <= 1; a++) {
        const i = x + a, j = y + b, q = j * n + i;
        if ((!a && !b) || i < 0 || j < 0 || i >= n || j >= n || !passable[q]) continue;
        if (a && b && noDiag(y * n + i, j * n + x)) continue;                 // не проскакивать реку по диагонали
        const v = g[c] + Math.hypot(a, b) * cost(q, i, j);
        if (v < g[q]) { g[q] = v; prev[q] = c; push(v + Math.hypot(i - tx, j - ty) * 0.9, q); }
      }
    }
    if (!Number.isFinite(g[to])) return null;
    const out = [to];
    while (out[0] !== from) out.unshift(prev[out[0]]);
    return out;
  };
}

// кратчайшая цепочка узлов по графу трактов
function walk(adj, pos, from, to) {
  const g = new Map([[from, 0]]), prev = new Map(), open = new Set([from]), done = new Set();
  while (open.size) {
    let c = null;
    for (const k of open) if (c === null || g.get(k) < g.get(c)) c = k;
    if (c === to) break;
    open.delete(c); done.add(c);
    for (const q of adj.get(c)) {
      if (done.has(q)) continue;
      const v = g.get(c) + Math.hypot(pos.get(q)[0] - pos.get(c)[0], pos.get(q)[1] - pos.get(c)[1]);
      if (!g.has(q) || v < g.get(q)) { g.set(q, v); prev.set(q, c); open.add(q); }
    }
  }
  if (!g.has(to)) return null;
  const out = [to];
  while (out[0] !== from) out.unshift(prev.get(out[0]));
  return out;
}
const link = (adj, a, b) => {
  if (a === b) return;
  if (!adj.has(a)) adj.set(a, new Set());
  if (!adj.has(b)) adj.set(b, new Set());
  adj.get(a).add(b); adj.get(b).add(a);
};

// ---------- планирование ----------
// map — карта (generateMap), caps — [[x, y], ...] столицы всех стран. Возвращает маршруты; roads.lines — линии для рисования
export function planRoads(map, caps) {
  const T = map.T, water = map.geo.water, noise = map.geo.noise, forestAt = map.geo.forestAt, land = map.land, W = T.W;
  const n = W / CELL, N = n * n;
  const pass = new Uint8Array(N), river = new Uint8Array(N), wet = new Uint8Array(N), comp = new Int32Array(N), block = new Uint8Array(N);
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    const x = (i + 0.5) * CELL, y = (j + 0.5) * CELL;
    pass[j * n + i] = T.dist(x, y) < -9 && T.walkable(x, y) && !water.nearLake(x, y, 10) ? 1 : 0;
  }
  water.rivers.forEach((rv, ri) => {
    const R = densify(rv.pts, rv.w);
    R.c.forEach((p, k) => {
      const r = R.hw[k] + 6;
      for (let y = p[1] - r; y <= p[1] + r; y += CELL / 2) for (let x = p[0] - r; x <= p[0] + r; x += CELL / 2) {
        const i = (x / CELL) | 0, j = (y / CELL) | 0;
        if (i < 0 || j < 0 || i >= n || j >= n) continue;
        river[j * n + i] = 1;
        if (Math.hypot((i + 0.5) * CELL - p[0], (j + 0.5) * CELL - p[1]) <= Math.max(6.5, R.hw[k] + 3)) wet[j * n + i] = ri + 1;   // само русло
      }
    });
  });
  const cellOf = (x, y) => clamp((y / CELL) | 0, 0, n - 1) * n + clamp((x / CELL) | 0, 0, n - 1);
  let comps = 0;                                           // материки и острова: flood-fill по проходимой суше
  const queue = new Int32Array(N);
  for (let s = 0; s < N; s++) {
    if (!pass[s] || comp[s]) continue;
    comp[s] = ++comps;
    let qh = 0, qt = 0;
    queue[qt++] = s;
    while (qh < qt) {
      const c = queue[qh++], x = c % n;
      if (x > 0 && pass[c - 1] && !comp[c - 1]) { comp[c - 1] = comps; queue[qt++] = c - 1; }
      if (x < n - 1 && pass[c + 1] && !comp[c + 1]) { comp[c + 1] = comps; queue[qt++] = c + 1; }
      if (c >= n && pass[c - n] && !comp[c - n]) { comp[c - n] = comps; queue[qt++] = c - n; }
      if (c < N - n && pass[c + n] && !comp[c + n]) { comp[c + n] = comps; queue[qt++] = c + n; }
    }
  }
  for (const c of caps) {                                  // замки объезжаем стороной
    const R = SIDE + 24;
    for (let y = c[1] - R; y <= c[1] + R; y += CELL / 2) for (let x = c[0] - R; x <= c[0] + R; x += CELL / 2) if (inRoadZone(c, x, y, 2)) block[cellOf(x, y)] = 1;
  }

  // ---- 1. связность по суше и граф: остовное дерево + кольца отдельно для каждого материка ----
  const d = (a, b) => Math.hypot(caps[a][0] - caps[b][0], caps[a][1] - caps[b][1]);
  const groups = new Map();
  caps.forEach((c, i) => { const id = comp[cellOf(c[0], c[1])]; if (!id) return; if (!groups.has(id)) groups.set(id, []); groups.get(id).push(i); });
  const links = [];
  for (const g of groups.values()) {
    if (g.length < 2) continue;
    const tree = [], inTree = [g[0]];
    while (inTree.length < g.length) {                     // остовное дерево (Прим)
      let best = null;
      for (const a of inTree) for (const b of g) if (!inTree.includes(b) && (!best || d(a, b) < d(best[0], best[1]))) best = [a, b];
      tree.push(best); inTree.push(best[1]);
    }
    const rest = [];
    for (let i = 0; i < g.length; i++) for (let j = i + 1; j < g.length; j++) {
      if (!tree.some(([p, q]) => (p === g[i] && q === g[j]) || (p === g[j] && q === g[i]))) rest.push([g[i], g[j]]);
    }
    rest.sort((p, q) => d(...p) - d(...q));
    links.push(...tree, ...rest.slice(0, g.length >= 5 ? 2 : g.length >= 3 ? 1 : 0));   // кольцевые тракты между ближайшими соседями
  }

  // ---- 2. маршруты A*: проложенное дёшево, рядом с проложенным дорого, второй мост рядом запрещён ----
  const road = new Uint8Array(N), beside = new Uint8Array(N), crossings = [], pos = new Map(), adj = new Map(), alias = new Map(), found = [];
  const base = new Float32Array(N).fill(-1);
  const baseCost = (q, i, j) => {
    let c = base[q];
    if (c >= 0) return c;
    const x = (i + 0.5) * CELL, y = (j + 0.5) * CELL;
    c = 1 + 1.4 * noise(x / 70, y / 70) + 0.4 * forestAt(x, y) + 4 * smooth(0.6, 0.78, T.heightAt(x, y));
    if (land.dist(x, y) > -45) c += 1.5;
    if (river[q]) c += 2;
    if (block[q]) c = 400;
    return (base[q] = c);
  };
  const cellXY = q => [(q % n + 0.5) * CELL, ((q / n | 0) + 0.5) * CELL];
  const stems = caps.map((c, i) => {                       // прямой выход вниз: фиксированные узлы у каждого замка
    const E = exitOf(c), keys = ['e' + i];
    pos.set('e' + i, E);
    for (const [name, dy] of [['m', 16], ['n', 32]]) {
      const p = [E[0], E[1] + dy], q = cellOf(...p);
      if (!pass[q] || wet[q]) break;
      pos.set(name + i, p); keys.push(name + i); alias.set(q, name + i);
    }
    return keys;
  });
  const search = makeSearch(n);
  const noDiag = (p, q) => (wet[p] && wet[q]) || (!pass[p] && !pass[q]);
  for (const [a, b] of links) {
    const A = pos.get(stems[a].at(-1)), B = pos.get(stems[b].at(-1));
    const path = search(cellOf(...A), cellOf(...B), pass, (q, i, j) => {
      if (road[q]) return ROAD_COST;
      let c = baseCost(q, i, j);
      if (beside[q]) c += 2.2;
      const r = wet[q];
      if (r) {
        const x = (i + 0.5) * CELL, y = (j + 0.5) * CELL;
        c += crossings.some(o => o[2] === r && Math.hypot(o[0] - x, o[1] - y) < BRIDGE_GAP) ? 600 : 9;
      }
      return c;
    }, noDiag);
    if (!path) continue;
    const keys = path.slice(1, -1).map(q => {
      if (alias.has(q)) return alias.get(q);
      pos.set(q, cellXY(q));
      return q;
    });
    const full = [...stems[a], ...keys, ...[...stems[b]].reverse()];
    for (let i = 1; i < full.length; i++) link(adj, full[i - 1], full[i]);
    for (const q of path) {
      if (wet[q] && !road[q]) crossings.push([...cellXY(q), wet[q]]);
      road[q] = 1;
      for (let dj = -2; dj <= 2; dj++) for (let di = -2; di <= 2; di++) { const k = q + dj * n + di; if (k >= 0 && k < N) beside[k] = 1; }
    }
    found.push([a, b]);
  }

  // ---- 3. граф: убираем треугольники из соседних диагоналей и всё, по чему не идёт ни один кратчайший маршрут ----
  const len = (a, b) => Math.hypot(pos.get(a)[0] - pos.get(b)[0], pos.get(a)[1] - pos.get(b)[1]);
  for (const [a, set] of adj) for (const b of [...set]) {
    if ([...set].some(c => c !== b && adj.get(b).has(c) && len(a, b) > len(a, c) && len(a, b) > len(b, c))) { set.delete(b); adj.get(b).delete(a); }
  }
  const net = new Map(), routes = [];
  for (const [a, b] of found) {
    const r = walk(adj, pos, 'e' + a, 'e' + b);
    if (!r) continue;
    for (let i = 1; i < r.length; i++) link(net, r[i - 1], r[i]);
    routes.push({ a, b, keys: r });
  }

  // ---- 4. релаксация всего графа разом: лесенка сетки и прямые углы превращаются в плавные дуги ----
  const wetHome = new Map([...net.keys()].map(k => [k, wet[cellOf(...pos.get(k))]]));
  const ok = (k, p) => land.dist(p[0], p[1]) < -3 && !water.nearLake(p[0], p[1], 3) && (wetHome.get(k) || !wet[cellOf(...p)]);
  for (let it = 0; it < 14; it++) {
    for (const [k, set] of net) {
      if (typeof k === 'string' && k[0] === 'e') continue;
      const p = pos.get(k);
      let x = 0, y = 0;
      for (const q of set) { x += pos.get(q)[0]; y += pos.get(q)[1]; }
      const next = pushRoad([(p[0] + x / set.size) / 2, (p[1] + y / set.size) / 2], caps);
      if (ok(k, next)) pos.set(k, next);
    }
  }

  // ---- 5. цепочки между развилками: каждый участок существует в единственном экземпляре ----
  const chains = [], seg = new Map();
  const ek = (a, b) => a + '>' + b;
  for (const [s, set] of net) {
    if (set.size === 2) continue;
    for (const first of set) {
      if (seg.has(ek(s, first))) continue;
      const keys = [s, first];
      while (net.get(keys.at(-1)).size === 2) keys.push([...net.get(keys.at(-1))].find(q => q !== keys.at(-2)));
      const pts = resample(chaikin(keys.map(k => pos.get(k))).map(p => pushRoad(p, caps)), 3).map(p => pushRoad(p, caps));
      for (let it = 0; it < 40; it++) {                        // разглаживаем мелкие ступеньки; концы участка на месте
        for (let i = 1; i + 1 < pts.length; i++) {
          const next = pushRoad([(pts[i - 1][0] + 2 * pts[i][0] + pts[i + 1][0]) / 4, (pts[i - 1][1] + 2 * pts[i][1] + pts[i + 1][1]) / 4], caps);
          if (land.dist(next[0], next[1]) < -3 && !water.nearLake(next[0], next[1], 3)) pts[i] = next;
        }
      }
      const chain = { pts, w: ROAD_W, bb: null };
      chains.push(chain);
      for (let i = 1; i < keys.length; i++) {
        seg.set(ek(keys[i - 1], keys[i]), { chain, fwd: true, first: i === 1 });
        seg.set(ek(keys[i], keys[i - 1]), { chain, fwd: false, first: i === keys.length - 1 });
      }
    }
  }
  // мосты: по одному на переход, строго поперёк русла; дорога выпрямляется вдоль оси моста
  for (const c of chains) {
    c.bridges = bridgesOf(c.pts, water.rivers);
    for (const b of c.bridges) straighten(c.pts, b);
    c.bridges = bridgesOf(c.pts, water.rivers);
    c.bb = boundsOf(c.pts);
  }

  const roads = routes.map(({ a, b, keys }) => {
    const pts = straight(caps[a]);
    for (let i = 1; i < keys.length; i++) {
      const s = seg.get(ek(keys[i - 1], keys[i]));
      if (s.first) pts.push(...(s.fwd ? s.chain.pts : [...s.chain.pts].reverse()).slice(1));
    }
    pts.push(...straight(caps[b]).reverse().slice(1));
    return { a, b, pts, w: ROAD_W, hw: ROAD_W, bridges: [], bb: boundsOf(pts) };
  });
  const stubs = caps.map((c, i) => { const pts = straight(c); return { pts, w: ROAD_W, bridges: [], bb: boundsOf(pts), i }; });   // выход из ворот есть у каждой столицы
  for (const s of stubs) if (!roads.some(r => r.a === s.i || r.b === s.i)) roads.push({ a: s.i, b: s.i, pts: s.pts, w: ROAD_W, hw: ROAD_W, bridges: [], bb: s.bb });
  roads.lines = [...chains, ...stubs];
  roads.groups = [...groups.values()];
  roads.links = links;
  return roads;
}

// ---------- рисование ----------
const offset = (pts, d) => pts.map((p, i) => {
  const q = pts[Math.min(i + 1, pts.length - 1)], o = pts[Math.max(i - 1, 0)];
  const dx = q[0] - o[0], dy = q[1] - o[1], l = Math.hypot(dx, dy) || 1;
  return [p[0] - dy / l * d, p[1] + dx / l * d];
});

const EDGE = [[1.7, 'rgba(70,72,44,0.22)'], [1.42, 'rgba(70,70,44,0.4)'], [1.18, '#6b664b']];
const FILL = [[1, '#4a3b2a'], [0.74, '#54432f'], [0.4, '#5c4a34']];
// проход 1: только тёмные обводки всех линий
function drawEdges(ctx, lines) {
  for (const [k, col] of EDGE) for (const l of lines) strokeLine(ctx, l.pts, l.w * k, col);
}
// проход 2: заливка всех линий, затем колеи. Цвета непрозрачные, поэтому участок можно перерисовывать повторно
// грунтовка: травянисто-землистые края (#6b664b) плавно переходят в пыльно-песочную середину (#9e8e74); ширина слегка гуляет
function wavy(ctx, l, k, col, li, amp) {
  const p = l.pts;
  ctx.strokeStyle = col; ctx.lineCap = 'round';
  for (let i = 1; i < p.length; i++) {
    const w = l.w * k * (1 + (hr(li, i, 21) - 0.5) * amp);
    ctx.lineWidth = w; ctx.beginPath(); ctx.moveTo(p[i - 1][0], p[i - 1][1]); ctx.lineTo(p[i][0], p[i][1]); ctx.stroke();
  }
}
function drawFills(ctx, lines) {
  lines.forEach(l => { const li = l.bb[0] * 7 + l.bb[1]; wavy(ctx, l, 1.18, '#6b664b', li | 0, 0.22); wavy(ctx, l, 1.0, '#847a60', li | 0, 0.16); wavy(ctx, l, 0.66, '#9e8e74', li | 0, 0.14); wavy(ctx, l, 0.3, '#a89a7e', li | 0, 0.1); });
  lines.forEach(l => {                                          // зерно песка, трещинки сухой земли
    const li = (l.bb[0] * 7 + l.bb[1]) | 0;
    for (let i = 0; i < l.pts.length; i++) {
      const p = l.pts[i];
      for (let k = 0; k < 3; k++) {
        const a = hr(li, i, 30 + k) * 6.283, d = (hr(li, i, 33 + k) - 0.5) * l.w * 0.9;
        ctx.fillStyle = hr(li, i, 36 + k) < 0.5 ? 'rgba(60,50,34,0.35)' : 'rgba(214,200,164,0.4)';
        ctx.fillRect(p[0] + Math.cos(a) * d, p[1] + Math.sin(a) * d, RS * 0.9, RS * 0.9);
      }
      if (hr(li, i, 40) < 0.18) {
        const x = p[0] + (hr(li, i, 41) - 0.5) * l.w * 0.6, y = p[1] + (hr(li, i, 42) - 0.5) * l.w * 0.6;
        ctx.strokeStyle = 'rgba(70,58,38,0.5)'; ctx.lineWidth = 0.5 * RS; ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + (hr(li, i, 43) - 0.5) * 3 * RS, y + (hr(li, i, 44) - 0.5) * 3 * RS); ctx.lineTo(x + (hr(li, i, 45) - 0.5) * 5 * RS, y + (hr(li, i, 46) - 0.5) * 4 * RS); ctx.stroke();
      }
    }
  });
  for (const l of lines) {
    const pts = l.at ? l.pts.slice(0, -2) : l.pts;             // колея тропинки не пересекает тракт
    if (pts.length > 1) for (const s of [-1, 1]) strokeLine(ctx, offset(pts, s * l.w * 0.23), (l.at ? 0.8 : 0.9) * RS, 'rgba(88,74,50,0.55)');
  }
  for (const l of lines) if (l.at) yardFade(ctx, l);
}
// конец тропинки у постройки растворяется в земле двора
function yardFade(ctx, l) {
  let k = 1, d = 0;
  while (k < l.pts.length - 1 && d < 9 * K3) { d += Math.hypot(l.pts[k][0] - l.pts[k - 1][0], l.pts[k][1] - l.pts[k - 1][1]); k++; }
  const a = l.pts[0], b = l.pts[k - 1];
  for (const [wk, al] of [[2.3, 0.45], [1.3, 0.75]]) {
    const g = ctx.createLinearGradient(a[0], a[1], b[0], b[1]);
    g.addColorStop(0, `rgba(138,114,68,${al})`); g.addColorStop(0.35, `rgba(134,110,66,${al * 0.8})`); g.addColorStop(1, 'rgba(126,104,62,0)');
    strokeLine(ctx, l.pts.slice(0, k), l.w * wk, g);
  }
}

// детерминированная случайность по (линия, точка): соседние плитки рисуют одни и те же камешки и траву
const hr = (li, i, k) => {
  let h = Math.imul(li * 9973 + i * 131 + k * 7919 + 1, 2246822519);
  h ^= h >>> 13; h = Math.imul(h, 3266489917);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
};
const near = (l, box, m) => !box || (l.bb[2] >= box[0] - m && l.bb[0] <= box[2] + m && l.bb[3] >= box[1] - m && l.bb[1] <= box[3] + m);

// box — окно плитки в мировых координатах (null — весь мир, общий вид)
export function drawRoads(ctx, roads, box = null) {
  ctx.lineCap = ctx.lineJoin = 'round';
  const all = roads.lines || [], lines = all.filter(l => near(l, box, 8));
  if (!lines.length) return;
  drawEdges(ctx, lines);                                       // проход 1: обводка всех дорог
  drawFills(ctx, lines);                                       // проход 2: заливка и колея поверх
  if (!box || ctx.getTransform().a >= 1) {
    all.forEach((r, li) => {
      if (!lines.includes(r)) return;
      r.pts.forEach((p, i) => {
        if (i % 2) return;
        const x = p[0] + (hr(li, i, 1) - 0.5) * r.w * 0.8, y = p[1] + (hr(li, i, 2) - 0.5) * r.w * 0.8;
        if (box && (x < box[0] || x > box[2] || y < box[1] || y > box[3])) return;
        ctx.fillStyle = hr(li, i, 3) < 0.5 ? '#6a6658' : '#3e3424';
        ctx.beginPath(); ctx.arc(x, y, (0.5 + hr(li, i, 4) * 0.8) * RS, 0, 7); ctx.fill();
        if (hr(li, i, 5) < 0.35) {                              // трава на обочине
          const side = hr(li, i, 6) < 0.5 ? -1 : 1, q = offset(r.pts.slice(Math.max(0, i - 1), i + 2), side * r.w * 0.85)[i ? 1 : 0];
          ctx.strokeStyle = hr(li, i, 7) < 0.5 ? '#243a18' : '#3a5026'; ctx.lineWidth = 0.9 * RS;
          ctx.beginPath(); ctx.moveTo(q[0] - 2 * RS, q[1] - 2.5 * RS); ctx.lineTo(q[0], q[1]); ctx.lineTo(q[0] + 2 * RS, q[1] - 3 * RS); ctx.stroke();
        }
      });
    });
  }
  drawBridges(ctx, lines.flatMap(r => r.bridges || []), ROAD_W);
}

// деревянный мост поперёк русла: настил из досок, перила со столбами, тень на воде
function drawBridges(ctx, list, w) {
  const drawn = [];
  const u = 2.2;                                             // детали настила; ширина моста 2h = w + 2.5 = 14.5
  for (const b of list) {
    if (drawn.some(o => o.ri === b.ri && Math.hypot(o.x - b.x, o.y - b.y) < 20 * u)) continue;
    drawn.push(b);
    const L = b.len, h = w / 2 + 1.25;
    ctx.save();
    ctx.translate(b.x, b.y);
    ctx.rotate(b.ang);
    ctx.fillStyle = 'rgba(6,20,28,0.45)'; ctx.fillRect(-L, -h + 0.9 * u, L * 2, h * 2 + 0.3 * u);
    ctx.fillStyle = '#1e130a'; ctx.fillRect(-L, -h, L * 2, h * 2);
    for (let x = -L + 0.2 * u, k = 0; x < L - 0.7 * u; x += 1.2 * u, k++) { ctx.fillStyle = k % 2 ? '#6a4a30' : '#523825'; ctx.fillRect(x, -h + 0.3 * u, 0.95 * u, h * 2 - 0.6 * u); }
    const posts = Math.max(2, Math.ceil(L * 2 / (7 * u)));
    for (const s of [-1, 1]) {
      ctx.fillStyle = '#7a5530'; ctx.fillRect(-L - 0.3 * u, s * h - 0.3 * u, L * 2 + 0.6 * u, 0.6 * u);
      ctx.fillStyle = '#2f1f0e';
      for (let k = 0; k <= posts; k++) ctx.fillRect(-L + k * L * 2 / posts - 0.45 * u, s * h - 0.6 * u, 0.9 * u, 1.2 * u);
    }
    ctx.restore();
  }
}

// ---------- тропинка к постройке ----------
// Поиск по мелкой сетке от постройки до ближайшей точки сети дорог и тропинок. Замки и чужие постройки обходятся,
// тропинка кончается у края земляной площадки. Возвращает { pts, bridges, bb } или null.
const FINE = 4, REACH = 420;
const PAD_IN = 7;             // тропинка заходит на 6–8 px под слой здания

export function planBranch({ roads, paths }, from, caps, others, { land, water }) {
  const [bx, by] = from, n = Math.ceil(REACH * 2 / FINE), ox = bx - REACH, oy = by - REACH;
  const at = i => [ox + (i % n + 0.5) * FINE, oy + (((i / n) | 0) + 0.5) * FINE];
  const cellOf = (x, y) => { const i = Math.floor((x - ox) / FINE), j = Math.floor((y - oy) / FINE); return i < 0 || j < 0 || i >= n || j >= n ? -1 : j * n + i; };
  const goal = new Map();
  for (const r of [...roads, ...paths]) for (const p of r.pts) {
    const c = cellOf(p[0], p[1]);
    if (c >= 0 && !caps.some(k => inCastleZone(k, p[0], p[1], -0.5))) goal.set(c, p);
  }
  if (!goal.size) return null;
  const bridges = [...(roads.lines || []), ...paths].flatMap(l => l.bridges || []);
  const deck = new Set();                                     // клетки уже проложенной сети: по ним можно и через реку
  for (const r of [...roads, ...paths]) for (const p of resample(r.pts, 3)) { const c = cellOf(p[0], p[1]); if (c >= 0) deck.add(c); }
  for (const zone of [BUILD_ZONE, 50, 42]) {        // тесная деревня: круг препятствия чуть меньше
    const cost = new Float32Array(n * n).fill(-1);            // -1 — ещё не считали, 0 — нельзя
    const price = i => {
      if (cost[i] >= 0) return cost[i];
      const [x, y] = at(i);
      let c = 1;
      if (caps.some(k => inCastleZone(k, x, y, 1))) c = 0;
      else if (others.some(o => Math.hypot(o[0] - x, o[1] - y) < zone)) c = 0;
      else if (land.dist(x, y) > -8 || water.nearLake(x, y, 6)) c = 0;
      else if (water.isWater(x, y)) {                         // новый мостик — только если рядом нет готового
        const hit = riverHit(water.rivers, [x, y]);
        c = deck.has(i) ? 1 : hit && bridges.some(b => b.ri === hit.r && Math.hypot(b.x - x, b.y - y) < BRIDGE_GAP) ? 0 : 14;
      }
      return (cost[i] = c);
    };
    const g = new Float32Array(n * n).fill(Infinity), prev = new Int32Array(n * n).fill(-1), done = new Uint8Array(n * n);
    const start = cellOf(bx, by), heap = [[0, start]];
    const push = e => { let i = heap.push(e) - 1; while (i > 0) { const p = (i - 1) >> 1; if (heap[p][0] <= e[0]) break; heap[i] = heap[p]; i = p; } heap[i] = e; };
    const pop = () => {
      const top = heap[0], e = heap.pop();
      if (heap.length) {
        let i = 0;
        for (;;) { let c = 2 * i + 1; if (c >= heap.length) break; if (c + 1 < heap.length && heap[c + 1][0] < heap[c][0]) c++; if (heap[c][0] >= e[0]) break; heap[i] = heap[c]; i = c; }
        heap[i] = e;
      }
      return top;
    };
    g[start] = 0;
    let end = -1;
    while (heap.length) {
      const c = pop()[1];
      if (done[c]) continue;
      done[c] = 1;
      if (goal.has(c)) { end = c; break; }
      const x = c % n, y = (c / n) | 0;
      for (let b = -1; b <= 1; b++) for (let a = -1; a <= 1; a++) {
        const i = x + a, j = y + b, q = j * n + i;
        if ((!a && !b) || i < 0 || j < 0 || i >= n || j >= n) continue;
        const k = price(q);
        if (!k) continue;
        const v = g[c] + Math.hypot(a, b) * k;
        if (v < g[q]) { g[q] = v; prev[q] = c; push([v, q]); }
      }
    }
    if (end < 0) continue;
    const cells = [];
    for (let c = end; c >= 0; c = prev[c]) cells.push(c);
    cells.reverse();
    const raw = [from, ...cells.slice(1, -1).map(at), goal.get(end)];
    // спрямление: отрезок годится, если не задевает запретные клетки и не идёт по воде
    const clear = (p, q) => resample([p, q], 2).every(s => { const c = cellOf(s[0], s[1]); return c >= 0 && (Math.hypot(s[0] - bx, s[1] - by) < 4 * K3 || price(c) === 1); });
    let line = [raw[0]];
    for (let i = 0; i < raw.length - 1;) {
      let j = Math.min(raw.length - 1, i + 12);
      while (j > i + 1 && !clear(raw[i], raw[j])) j--;
      line.push(raw[j]); i = j;
    }
    line = chaikin(resample(line, 14 * K3 / 1.5));             // скругление углов
    const inPad = p => ((p[0] - bx) / (PAD.rx - PAD_IN)) ** 2 + ((p[1] - by - PAD.dy) / (PAD.ry - PAD_IN * 0.7)) ** 2 < 1;
    const dense = resample(line.map(p => pushOut(p, caps)), 2);
    const first = dense.findIndex(p => !inPad(p));
    if (first < 0) return null;
    const pts = dense.slice(first);
    if (pts.length < 2) return null;
    const fresh = bridgesOf(pts, water.rivers).filter(b => !bridges.some(o => o.ri === b.ri && Math.hypot(o.x - b.x, o.y - b.y) < BRIDGE_GAP));
    return { pts, at: from, w: ROAD_W * PATH_W, bridges: fresh, bb: boundsOf(pts) };
  }
  return null;
}

// новая тропинка на уже запечённом фоне: сначала её обводка, затем заново заливка всей сети в этом окне
export function drawBranch(ctx, path, { roads, paths }) {
  const [x0, y0, x1, y1] = path.bb, box = [x0 - 6, y0 - 6, x1 + 6, y1 + 6];
  const near2 = l => l.bb[2] >= box[0] - 3 && l.bb[0] <= box[2] + 3 && l.bb[3] >= box[1] - 3 && l.bb[1] <= box[3] + 3;
  const lines = [...(roads.lines || []), ...paths].filter(near2);
  ctx.save();
  ctx.beginPath(); ctx.rect(box[0], box[1], box[2] - box[0], box[3] - box[1]); ctx.clip();
  ctx.lineCap = ctx.lineJoin = 'round';
  drawEdges(ctx, [path]);
  drawFills(ctx, lines);
  for (const l of lines) drawBridges(ctx, l.bridges || [], l.w);
  ctx.restore();
}
