import { makeTerrain, LV } from './terrain.js?v=350';
import { makeWater, makeBank, paintWater, paintMask, densify } from './water.js?v=350';
import { buildMountains, drawMountains, drawScree, drawRock, MOUNT_H } from './mountains.js?v=350';
import { planRoads, drawRoads, TREE_GAP, CASTLE_HALF } from './roads.js?v=350';
import { CASTLE_WATER } from './scale.js?v=350';
import { installDecorAtlas } from './spriteatlas.js?v=350';
// Мир 8192x8192. Данные (высоты, биомы, деревья) лёгкие и считаются по seed; картинка рисуется лениво:
// мир режется на плитки CHUNK_SPAN x CHUNK_SPAN (16x16 = 256), каждая плитка рисуется на временном холсте
// 1024x1024 только когда попала в камеру, запекается видеокартой и холст сразу освобождается (см. render.js, main.js).
// Одинаковый seed даёт одинаковую карту.

export const WORLD_W = 8192;
export const WORLD_H = 8192;
export const CHUNK_SPAN = 512;     // сторона плитки в единицах мира; текстура плитки = CHUNK_SPAN * res px
export const OBJ_K = 0.36;         // масштаб природы (деревья, брёвна, камни, кусты)
export const GRID = 64;            // провинций по стороне: 64 x 64 = 4096 (по 128 единиц, как раньше)
export const NAV_CELL = 16;        // клетка навигации: 512 x 512

const SP = WORLD_W / GRID, JIT = SP * 0.3, CELL = 64, TAU = Math.PI * 2;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };

export function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const hash2 = (i, j, s) => {
  let h = Math.imul(i, 374761393) ^ Math.imul(j, 668265263) ^ Math.imul(s, 2246822519);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
};
const vnoise = (x, y, s) => {
  const i = Math.floor(x), j = Math.floor(y), fx = x - i, fy = y - j, u = fx * fx * (3 - 2 * fx), v = fy * fy * (3 - 2 * fy);
  const a = hash2(i, j, s), b = hash2(i + 1, j, s), c = hash2(i, j + 1, s), d = hash2(i + 1, j + 1, s);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
};

// ---------- рисование мелочей (стиль прежний) ----------
function rr(ctx, x, y, w, h, r) {
  ctx.beginPath(); ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath();
}
function blob(ctx, x, y, r, rgb, a) {
  const g = ctx.createRadialGradient(x, y, 0, x, y, r);
  g.addColorStop(0, `rgba(${rgb},${a})`); g.addColorStop(1, `rgba(${rgb},0)`);
  ctx.fillStyle = g; ctx.beginPath(); ctx.arc(x, y, r, 0, TAU); ctx.fill();
}
function ell(ctx, x, y, rx, ry, rot = 0) { ctx.beginPath(); ctx.ellipse(x, y, rx, ry, rot, 0, TAU); }
function small(ctx, x, y, draw) { ctx.save(); ctx.translate(x, y); ctx.scale(OBJ_K, OBJ_K); ctx.translate(-x, -y); draw(); ctx.restore(); }

function drawLog(ctx, x, y, len, w, ang, dr) {
  ctx.save(); ctx.translate(x, y); ctx.rotate(ang);
  ctx.fillStyle = 'rgba(20,28,8,0.30)'; rr(ctx, -len / 2 + 4, -w / 2 + 5, len, w, w * 0.45); ctx.fill();
  const g = ctx.createLinearGradient(0, -w / 2, 0, w / 2);
  g.addColorStop(0, '#5a3c24'); g.addColorStop(0.35, '#3E2A1C'); g.addColorStop(1, '#2B1C11');
  ctx.fillStyle = g; rr(ctx, -len / 2, -w / 2, len, w, w * 0.45); ctx.fill();
  ctx.strokeStyle = 'rgba(50,30,14,0.55)'; ctx.lineWidth = 0.9;
  for (let k = 0; k < 4; k++) {
    const yy = -w / 2 + w * (0.2 + k * 0.2);
    ctx.beginPath(); ctx.moveTo(-len / 2 + w * 0.5 + dr() * 3, yy); ctx.lineTo(len / 2 - w * 0.6 - dr() * 4, yy + (dr() - 0.5)); ctx.stroke();
  }
  if (dr() < 0.6) { ctx.fillStyle = 'rgba(88,128,44,0.8)'; for (let k = 0; k < 3; k++) { ell(ctx, -len / 2 + w + dr() * (len - 2 * w), -w * 0.22, 5 + dr() * 7, 2.4 + dr() * 2); ctx.fill(); } }
  const ex = len / 2 - w * 0.12;
  ctx.fillStyle = '#4f3118'; ell(ctx, ex, 0, w * 0.31, w * 0.5); ctx.fill();
  ctx.fillStyle = '#8a6a42'; ell(ctx, ex, 0, w * 0.25, w * 0.43); ctx.fill();
  ctx.strokeStyle = '#9a6b38'; ctx.lineWidth = 0.8;
  for (const f of [0.75, 0.5, 0.26]) { ell(ctx, ex, 0, w * 0.25 * f, w * 0.43 * f); ctx.stroke(); }
  ctx.restore();
}
function drawStump(ctx, x, y, r, dr) {
  ctx.fillStyle = 'rgba(20,28,8,0.30)'; ctx.beginPath(); ctx.arc(x + 4, y + 5, r, 0, TAU); ctx.fill();
  ctx.fillStyle = '#4f3118'; ctx.beginPath(); ctx.arc(x, y, r, 0, TAU); ctx.fill();
  ctx.fillStyle = '#8a6a42'; ctx.beginPath(); ctx.arc(x - 0.5, y - 0.5, r * 0.8, 0, TAU); ctx.fill();
  ctx.strokeStyle = '#a47440'; ctx.lineWidth = 0.9;
  for (const f of [0.62, 0.45, 0.3, 0.16]) { ctx.beginPath(); ctx.arc(x, y, r * f, 0, TAU); ctx.stroke(); }
  const a = dr() * TAU;
  ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + Math.cos(a) * r * 0.7, y + Math.sin(a) * r * 0.7); ctx.stroke();
  ctx.fillStyle = 'rgba(88,128,44,0.8)'; ell(ctx, x + r * 0.55, y + r * 0.6, r * 0.45, r * 0.26, 0.7); ctx.fill();
}
function drawBoulder(ctx, x, y, r, dr) { drawRock(ctx, x, y, r, dr); }
// кусты и камни рисует спрайт-атлас (spriteatlas.js): здесь остались только брёвна и пни

// ---------- кроны (атлас): каждая крона в трёх слоях ----------
// слой 0 — ствол и тёмная изнанка кроны (стоят неподвижно), слой 1 — средний ярус (в ветер сдвигается на 50%),
// слой 2 — верхний ярус (сдвигается на 100%). Тень на земле — отдельная ячейка и тоже неподвижна.
const SPR = 160, CROWN_PX = 58;
const LEAF = [['#16301a', '#233f1f', '#35502a', '#52683a'], ['#18341c', '#27461f', '#3b5a2c', '#5a7040'], ['#142d1e', '#1f4029', '#32553a', '#4e6e4c'], ['#1c3418', '#2e4a22', '#44602c', '#647a3e']];
const PINE = [['#0f261b', '#1a3d2a', '#2f5a40'], ['#112a1f', '#1e4430', '#34624a']];
const mkCanvas = n => { const cv = document.createElement('canvas'); cv.width = cv.height = n; return cv; };
function leafyCrown(dr, pal, hollow) {
  const cvs = [mkCanvas(SPR), mkCanvas(SPR), mkCanvas(SPR)], ctxs = cvs.map(q => q.getContext('2d')), m = SPR / 2, c0 = ctxs[0];
  if (hollow) {
    c0.strokeStyle = '#5b3d22'; c0.lineCap = 'round'; c0.lineWidth = 3.4;
    for (let b = 0; b < 5; b++) { const a = dr() * TAU; c0.beginPath(); c0.moveTo(m + 3, m + 3); c0.lineTo(m + 3 + Math.cos(a) * 34, m + 3 + Math.sin(a) * 34); c0.stroke(); }
    c0.fillStyle = '#46301a'; c0.beginPath(); c0.arc(m + 3, m + 3, 7.5, 0, TAU); c0.fill();
  } else { c0.fillStyle = '#3a2814'; c0.beginPath(); c0.arc(m + 3, m + 3, 6, 0, TAU); c0.fill(); }
  const n = 6 + Math.floor(dr() * 5), lobes = [];
  for (let i = 0; i < n; i++) { const a = (i / n) * TAU + dr() * 0.5, d = hollow ? 24 + dr() * 7 : 10 + dr() * 20; lobes.push({ x: m + Math.cos(a) * d, y: m + Math.sin(a) * d, r: 21 + dr() * 8, d: hollow ? i % 2 : d }); }
  if (!hollow) lobes.push({ x: m - 2, y: m - 2, r: 29, d: -1 });
  const cut = hollow ? 0.5 : lobes.map(l => l.d).sort((p, q) => p - q)[Math.floor(lobes.length / 2)];
  for (const l of lobes) { l.layer = l.d <= cut ? 2 : 1; }                // внутренние лопасти — наверху, внешние — ярусом ниже
  for (const l of lobes) {                                                // тёмная изнанка всех лопастей — неподвижный слой
    c0.fillStyle = '#122a16'; c0.beginPath(); c0.arc(l.x + 2, l.y + 3, l.r + 3.2, 0, TAU); c0.fill();
    c0.fillStyle = pal[0]; c0.beginPath(); c0.arc(l.x + 2, l.y + 3, l.r, 0, TAU); c0.fill();
  }
  lobes.sort((p, q) => p.y - q.y);
  for (const l of lobes) {
    const c = ctxs[l.layer];
    c.fillStyle = '#122a16'; c.beginPath(); c.arc(l.x + 2, l.y + 3, l.r + 3.2, 0, TAU); c.fill();
    c.fillStyle = pal[0]; c.beginPath(); c.arc(l.x + 2, l.y + 3, l.r, 0, TAU); c.fill();
    c.fillStyle = pal[1]; c.beginPath(); c.arc(l.x, l.y, l.r * 0.93, 0, TAU); c.fill();
    c.fillStyle = pal[2]; c.beginPath(); c.arc(l.x - l.r * 0.18, l.y - l.r * 0.2, l.r * 0.66, 0, TAU); c.fill();
    c.globalAlpha = 0.55; c.fillStyle = pal[3]; c.beginPath(); c.arc(l.x - l.r * 0.32, l.y - l.r * 0.34, l.r * 0.3, 0, TAU); c.fill();
    c.globalAlpha = 0.9;
    for (let k = 0; k < 9; k++) { const la = dr() * TAU, ld = dr() * l.r * 0.8; c.fillStyle = dr() < 0.5 ? pal[2] : pal[0]; ell(c, l.x + Math.cos(la) * ld, l.y + Math.sin(la) * ld, 4.6, 2.7, dr() * Math.PI); c.fill(); }
    c.globalAlpha = 1;
  }
  return cvs;
}
function pineCrown(dr, pal) {
  const cvs = [mkCanvas(SPR), mkCanvas(SPR), mkCanvas(SPR)], ctxs = cvs.map(q => q.getContext('2d')), m = SPR / 2;
  [[11, 54, 0], [9, 41, 0.3], [7, 27, 0.6]].forEach(([petals, R, off], li) => {
    const c = ctxs[li];                                                   // ярус кроны = слой
    for (let i = 0; i < petals; i++) {
      const a = (i / petals) * TAU + off + dr() * 0.15, lit = Math.cos(a + Math.PI * 0.75) > 0.35;
      c.fillStyle = lit ? pal[Math.min(2, li + 1)] : pal[li];
      c.beginPath(); c.moveTo(m, m);
      c.quadraticCurveTo(m + Math.cos(a - 0.34) * R * 0.7, m + Math.sin(a - 0.34) * R * 0.7, m + Math.cos(a) * R, m + Math.sin(a) * R);
      c.quadraticCurveTo(m + Math.cos(a + 0.34) * R * 0.7, m + Math.sin(a + 0.34) * R * 0.7, m, m);
      c.fill(); c.strokeStyle = '#122a16'; c.lineWidth = 3; c.stroke();
    }
  });
  ctxs[0].fillStyle = '#3a2814'; ctxs[0].beginPath(); ctxs[0].arc(m, m, 5, 0, TAU); ctxs[0].fill();
  ctxs[2].fillStyle = pal[2]; ctxs[2].beginPath(); ctxs[2].arc(m - 3, m - 3, 7, 0, TAU); ctxs[2].fill();
  return cvs;
}
export const ATLAS = { size: 1024, cell: SPR, cols: 6, crown: CROWN_PX };
function makeAtlas(dr) {
  const variants = [];
  LEAF.forEach(p => variants.push(leafyCrown(dr, p, false), leafyCrown(dr, p, true)));
  const leafy = variants.length;
  PINE.forEach(p => variants.push(pineCrown(dr, p)));
  const cv = mkCanvas(ATLAS.size), c = cv.getContext('2d');
  variants.forEach((layers, v) => layers.forEach((img, l) => { const i = v * 3 + l; c.drawImage(img, (i % 6) * SPR, ((i / 6) | 0) * SPR); }));
  const s = variants.length * 3;                                        // ячейка тени: после всех слоёв
  blob(c, (s % 6) * SPR + 80, ((s / 6) | 0) * SPR + 80, 78, '20,30,10', 0.42);
  return { canvas: cv, leafy, pine: PINE.length, shadow: s, layers: 3 };
}

// ---------- навигация: сетка 512x512 (шаг 16 px) ----------
function makeNav(T, water) {
  const n = WORLD_W / NAV_CELL, pass = new Uint8Array(n * n), comp = new Int32Array(n * n), river = new Uint8Array(n * n), wet = new Uint8Array(n * n);
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    const x = (i + 0.5) * NAV_CELL, y = (j + 0.5) * NAV_CELL;
    pass[j * n + i] = T.dist(x, y) < -9 && T.walkable(x, y) && !water.nearLake(x, y, 10) ? 1 : 0;
  }
  // русла: клетка занята рекой, если центр ближе полуширины + 8 (половина клетки): между двумя свободными клетками реки нет
  water.rivers.forEach((rv, ri) => {
    const R = densify(rv.pts, rv.w);
    R.c.forEach((p, k) => {
      const r = R.hw[k] + NAV_CELL / 2;
      for (let j = Math.max(0, Math.floor((p[1] - r) / NAV_CELL)); j <= Math.min(n - 1, Math.floor((p[1] + r) / NAV_CELL)); j++) {
        for (let i = Math.max(0, Math.floor((p[0] - r) / NAV_CELL)); i <= Math.min(n - 1, Math.floor((p[0] + r) / NAV_CELL)); i++) {
          const d = Math.hypot((i + 0.5) * NAV_CELL - p[0], (j + 0.5) * NAV_CELL - p[1]);
          if (d <= r) river[j * n + i] = 1;
          if (d <= R.hw[k] + 2) wet[j * n + i] = ri + 1;
        }
      }
    });
  });
  const sizes = [0];
  let id = 0;
  for (let s = 0; s < n * n; s++) {
    if (!pass[s] || comp[s]) continue;
    comp[s] = ++id;
    const list = [s];
    for (let k = 0; k < list.length; k++) {
      const c = list[k], x = c % n;
      if (x > 0 && pass[c - 1] && !comp[c - 1]) { comp[c - 1] = id; list.push(c - 1); }
      if (x < n - 1 && pass[c + 1] && !comp[c + 1]) { comp[c + 1] = id; list.push(c + 1); }
      if (c >= n && pass[c - n] && !comp[c - n]) { comp[c - n] = id; list.push(c - n); }
      if (c < n * n - n && pass[c + n] && !comp[c + n]) { comp[c + n] = id; list.push(c + n); }
    }
    sizes.push(list.length);
  }
  const cellOf = (x, y) => Math.min(n - 1, Math.max(0, (y / NAV_CELL) | 0)) * n + Math.min(n - 1, Math.max(0, (x / NAV_CELL) | 0));
  // обитаемая суша: материк или остров, где поместится государство (не менее 300 клеток = ~77 000 ед.^2)
  const inMain = (x, y) => sizes[comp[cellOf(x, y)]] >= 300;
  // столица: не ближе CASTLE_WATER (125) к рекам, озёрам и берегу моря
  return { n, pass, comp, sizes, river, wet, road: new Uint8Array(n * n), cellOf, inMain, canSettle: (x, y) => inMain(x, y) && T.settleOk(x, y) && !water.nearWater(x, y, CASTLE_WATER) };
}

// res — пикселей плитки на единицу мира (2 — чётко, 1 — для слабых телефонов; всегда степень двойки)
export function generateMap(seed = 12345, res = 2) {
  const T = makeTerrain(WORLD_W, rng((seed * 52361 + 7) >>> 0));
  const water = makeWater({ W: WORLD_W, H: WORLD_H, rand: rng((seed * 9176 + 3) >>> 0), noise: (x, y) => vnoise(x, y, 5), T });
  const land = { dist: T.dist, size: T.N, step: T.step };
  const mount = buildMountains(T, seed, (x, y) => T.dist(x, y) < -20 && water.wdist(x, y) > 14 && T.heightAt(x, y) < MOUNT_H);
  const bank = makeBank(water);

  // провинции: углы сетки, внутренние сдвигаются; land — есть ли в провинции суша
  const rand = rng(seed), W1 = GRID + 1, corners = [];
  for (let j = 0; j <= GRID; j++) for (let i = 0; i <= GRID; i++) {
    let x = i * SP, y = j * SP;
    if (i > 0 && i < GRID) x += (rand() * 2 - 1) * JIT;
    if (j > 0 && j < GRID) y += (rand() * 2 - 1) * JIT;
    corners[j * W1 + i] = { x, y };
  }
  const provinces = [];
  for (let j = 0; j < GRID; j++) for (let i = 0; i < GRID; i++) {
    const q = [corners[j * W1 + i], corners[j * W1 + i + 1], corners[(j + 1) * W1 + i + 1], corners[(j + 1) * W1 + i]];
    const cx = (q[0].x + q[1].x + q[2].x + q[3].x) / 4, cy = (q[0].y + q[1].y + q[2].y + q[3].y) / 4;
    const isLand = [[cx, cy], ...q.map(p => [(p.x + cx) / 2, (p.y + cy) / 2])].some(([x, y]) => T.dist(x, y) < -8);
    provinces.push({ index: j * GRID + i, i, j, q, cx, cy, land: isLand });
  }
  const provinceAt = (x, y) => {
    const ci = clamp((x / SP) | 0, 0, GRID - 1), cj = clamp((y / SP) | 0, 0, GRID - 1);
    let best = cj * GRID + ci, bd = Infinity;
    for (let j = Math.max(0, cj - 1); j <= Math.min(GRID - 1, cj + 1); j++) for (let i = Math.max(0, ci - 1); i <= Math.min(GRID - 1, ci + 1); i++) {
      const p = provinces[j * GRID + i], d = (p.cx - x) ** 2 + (p.cy - y) ** 2;
      if (d < bd) { bd = d; best = p.index; }
    }
    return best;
  };

  const nav = makeNav(T, water);

  // ---- деревья: детерминированно по ячейкам 64x64, считаются только для загруженных плиток ----
  const atlas = makeAtlas(rng((seed * 31337 + 5) >>> 0));
  const decorSt = installDecorAtlas(res);              // кусты и камни: атлас запекается один раз на размер плитки
  const cellSeed = (ci, cj, salt) => (Math.imul(ci + 1, 73856093) ^ Math.imul(cj + 1, 19349663) ^ Math.imul(seed + salt * 1013, 83492791)) >>> 0;
  const cuts = [];                                    // вырубки: { box, pred } — под зданиями, дорогами и тропинками
  const TF = { h: 0, m: 0, d: 0, f: 0 };
  const genTrees = (x0, y0, x1, y1) => {
    const out = [];
    for (let cj = Math.max(0, Math.floor(y0 / CELL)); cj <= Math.min(WORLD_H / CELL - 1, Math.floor(y1 / CELL)); cj++) {
      for (let ci = Math.max(0, Math.floor(x0 / CELL)); ci <= Math.min(WORLD_W / CELL - 1, Math.floor(x1 / CELL)); ci++) {
        const r = rng(cellSeed(ci, cj, 1));
        for (let t = 0; t < 70; t++) {
          const x = (ci + r()) * CELL, y = (cj + r()) * CELL, rad = (9 + r() * 6) * OBJ_K * 1.5 * 1.9, u = r(), pr = r();   // крона 28–44 м   // числа берутся всегда: результат не зависит от рамки
          if (x < x0 || x >= x1 || y < y0 || y >= y1) continue;
          T.fieldsAt(x, y, TF);
          if (TF.d > -4) continue;
          const hh = TF.h, p = TF.f * 0.9 + (hh >= LV.PLAIN_MIN && hh < 0.69 ? 0.02 : 0);
          if (pr >= p || !(hh >= LV.PLAIN_MIN && hh < LV.MOUNT && TF.d < -(rad + 6)) || water.wdist(x, y) < rad + 12) continue;    // у воды просека: река не упирается в лес
          const tr = { x, y, r: rad, k: u < 0.3 ? atlas.leafy + Math.floor(u / 0.3 * atlas.pine) : Math.floor((u - 0.3) / 0.7 * atlas.leafy) };
          let cut = false;
          for (let q = 0; q < cuts.length; q++) { const c = cuts[q]; if (x >= c.box[0] && x <= c.box[2] && y >= c.box[1] && y <= c.box[3] && c.pred(tr)) { cut = true; break; } }
          if (cut) continue;
          out.push(tr);
        }
      }
    }
    return out.sort((a, b) => a.y - b.y);
  };

  // ---- плитки ----
  const side = WORLD_W / CHUNK_SPAN, tiles = [];
  for (let j = 0; j < side; j++) for (let i = 0; i < side; i++) tiles.push({ key: j * side + i, i, j, x: i * CHUNK_SPAN, y: j * CHUNK_SPAN, size: CHUNK_SPAN, dirty: false, decals: [] });
  const treeCache = new Map();
  const treesFor = t => { let l = treeCache.get(t); if (!l) treeCache.set(t, l = genTrees(t.x, t.y, t.x + t.size, t.y + t.size)); return l; };
  const treesIn = (x0, y0, x1, y1) => genTrees(x0, y0, x1, y1);
  const tilesIn = (x0, y0, x1, y1) => {
    const out = [];
    for (let j = clamp(Math.floor(y0 / CHUNK_SPAN), 0, side - 1); j <= clamp(Math.floor(y1 / CHUNK_SPAN), 0, side - 1); j++) {
      for (let i = clamp(Math.floor(x0 / CHUNK_SPAN), 0, side - 1); i <= clamp(Math.floor(x1 / CHUNK_SPAN), 0, side - 1); i++) out.push(tiles[j * side + i]);
    }
    return out;
  };
  // вырубка: удаляет деревья, для которых pred истинна, и запоминает правило для ещё не созданных плиток
  const cutTrees = (box, pred) => {
    cuts.push({ box, pred });
    const hit = tilesIn(box[0], box[1], box[2], box[3]);
    for (const t of hit) {
      const l = treeCache.get(t);
      if (l) for (let i = l.length - 1; i >= 0; i--) if (l[i].x >= box[0] && l[i].x <= box[2] && l[i].y >= box[1] && l[i].y <= box[3] && pred(l[i])) l.splice(i, 1);
      t.dirty = true;
    }
    return hit;
  };
  // плитки, которых касается ломаная (с запасом margin); длинная диагональная дорога не трогает плитки в углах своей рамки
  const tilesAlong = (pts, margin) => {
    const set = new Set();
    for (const p of pts) for (const t of tilesIn(p[0] - margin, p[1] - margin, p[0] + margin, p[1] + margin)) set.add(t);
    return [...set];
  };
  // вырубка вдоль ломаной: деревья ближе gap к любой её точке
  const cutAlong = (pts, gap) => {
    const grid = new Map(), key = (x, y) => Math.floor(y / gap) * 100000 + Math.floor(x / gap);
    for (const p of pts) { const k = key(p[0], p[1]); if (!grid.has(k)) grid.set(k, []); grid.get(k).push(p); }
    const pred = t => {
      for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) {
        for (const p of grid.get(key(t.x, t.y) + j * 100000 + i) || []) if (Math.hypot(p[0] - t.x, p[1] - t.y) < gap) return true;
      }
      return false;
    };
    let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
    for (const p of pts) { x0 = Math.min(x0, p[0]); y0 = Math.min(y0, p[1]); x1 = Math.max(x1, p[0]); y1 = Math.max(y1, p[1]); }
    const box = [x0 - gap, y0 - gap, x1 + gap, y1 + gap];
    cuts.push({ box, pred });
    for (const t of tilesAlong(pts, gap)) {
      const l = treeCache.get(t);
      if (l) for (let i = l.length - 1; i >= 0; i--) if (pred(l[i])) l.splice(i, 1);
      t.dirty = true;
    }
  };

  // ---- земля: цвет по биому ----
  const C = { grass: [108, 125, 70], grass2: [122, 140, 80], moss: [85, 100, 54], dry: [142, 137, 82], forest: [70, 88, 48], sand: [166, 148, 104], wet: [112, 96, 68], foot: [96, 92, 78], rock: [74, 71, 66] };
  const mx = (a, b, t) => a + (b - a) * t;
  const F = { h: 0, m: 0, d: 0, f: 0 };
  function colorAt(x, y, o) {
    x = Math.round(x / 2) * 2; y = Math.round(y / 2) * 2;                   // пиксельная сетка 2×2 мировых px
    T.fieldsAt(x, y, F);                                      // высота, влажность, берег и лес за один проход
    const h = F.h, m = F.m, d = F.d;
    const t = smooth(0.3, 0.7, 0.6 * vnoise(x / 240, y / 240, 1) + 0.4 * vnoise(x / 60, y / 60, 2)), n3 = vnoise(x / 17, y / 17, 3);
    let r = mx(C.grass[0], C.grass2[0], t), g = mx(C.grass[1], C.grass2[1], t), b = mx(C.grass[2], C.grass2[2], t);
    const mo = smooth(0.52, 0.72, vnoise(x / 130 + 9, y / 130, 8)) * 0.8 + smooth(0.6, 0.8, vnoise(x / 40, y / 40, 9)) * 0.25;   // мягкие пятна мха
    r = mx(r, C.moss[0], mo); g = mx(g, C.moss[1], mo); b = mx(b, C.moss[2], mo);
    const dry = smooth(0.5, 0.25, m) * 0.55;
    r = mx(r, C.dry[0], dry); g = mx(g, C.dry[1], dry); b = mx(b, C.dry[2], dry);
    const f = F.f * 0.85;
    r = mx(r, C.forest[0], f); g = mx(g, C.forest[1], f); b = mx(b, C.forest[2], f);
    const ft = smooth(0.64, 0.71, h), rk = smooth(0.70, 0.76, h);      // предгорья -> каменистая земля, дальше ровный тёмный камень под хребтами (без пятен и тумана)
    if (ft > 0) {
      const v = 1 + (vnoise(x / 90, y / 90, 4) - 0.5) * 0.12;
      r = mx(r, mx(C.foot[0], C.rock[0], rk) * v, ft); g = mx(g, mx(C.foot[1], C.rock[1], rk) * v, ft); b = mx(b, mx(C.foot[2], C.rock[2], rk) * v, ft);
    }
    const sa = smooth(-30, -14, d) * (1 - smooth(0.52, 0.6, h)), grain = (n3 - 0.5) * 14;
    r = mx(r, C.sand[0] + grain, sa); g = mx(g, C.sand[1] + grain, sa); b = mx(b, C.sand[2], sa);
    const wt = smooth(-9, -3, d);
    const v = 1 + (n3 - 0.5) * 0.14 + (vnoise(x / 6, y / 6, 11) - 0.5) * 0.08;
    o[0] = mx(r, C.wet[0], wt) * v; o[1] = mx(g, C.wet[1], wt) * v; o[2] = mx(b, C.wet[2], wt) * v;
  }
  // базовая окраска прямоугольника через картинку S x S, мягко растянутую на холст (преобразование ctx — мировое)
  const rgb = [0, 0, 0], scratch = new Map();                // ImageData и временный холст живут по одному на размер S
  function base(ctx, x0, y0, size, S) {
    let sc = scratch.get(S);
    if (!sc) {
      const tmp = document.createElement('canvas'); tmp.width = tmp.height = S;
      const tc = tmp.getContext('2d');
      scratch.set(S, sc = { tmp, tc, img: tc.createImageData(S, S) });
    }
    const img = sc.img, d = img.data, st = size / S;
    for (let j = 0; j < S; j++) for (let i = 0; i < S; i++) {
      colorAt(x0 + (i + 0.5) * st, y0 + (j + 0.5) * st, rgb);
      const q = (j * S + i) * 4;
      d[q] = rgb[0]; d[q + 1] = rgb[1]; d[q + 2] = rgb[2]; d[q + 3] = 255;
    }
    sc.tc.putImageData(img, 0, 0);
    ctx.imageSmoothingEnabled = true;
    ctx.drawImage(sc.tmp, x0, y0, size, size);
  }
  // мелочи по ячейкам 64x64: соседние плитки рисуют одни и те же объекты, шва нет
  function decor(ctx, t) {
    const M = 30, light = [], dark = [], FL = ['#8a8570', '#8a7a3a', '#7a5a64', '#5a6a8a'];
    const ok = (x, y, md) => T.dist(x, y) < -md && water.wdist(x, y) > md * 0.5;
    for (let cj = Math.max(0, Math.floor((t.y - M) / CELL)); cj <= Math.min(WORLD_H / CELL - 1, Math.floor((t.y + t.size + M) / CELL)); cj++) {
      for (let ci = Math.max(0, Math.floor((t.x - M) / CELL)); ci <= Math.min(WORLD_W / CELL - 1, Math.floor((t.x + t.size + M) / CELL)); ci++) {
        const r = rng(cellSeed(ci, cj, 7)), cx = ci * CELL, cy = cj * CELL;
        const hc = T.heightAt(cx + CELL / 2, cy + CELL / 2), fc = T.forestAt(cx + CELL / 2, cy + CELL / 2);
        for (let k = 0; k < 22; k++) {
          const x = cx + r() * CELL, y = cy + r() * CELL, h = (3.5 + r() * 4) * OBJ_K, e = (r() - 0.5) * 2;
          if (hc < 0.66 && ok(x, y, 14)) (k % 3 ? light : dark).push(x, y, h, e);
        }
        for (let k = 0; k < 2; k++) {                                                   // мелкие камешки
          const x = cx + r() * CELL, y = cy + r() * CELL, rx = (1.5 + r() * 1.8) * OBJ_K;
          if (!ok(x, y, 10) || T.heightAt(x, y) >= 0.67) continue;
          drawRock(ctx, x, y, rx * 1.3, r);
        }
        if (r() < 0.4 && fc < 0.3 && hc < 0.66) {                                       // редкие цветы
          const x = cx + r() * CELL, y = cy + r() * CELL;
          if (ok(x, y, 14)) { ctx.fillStyle = FL[(r() * 4) | 0]; ctx.beginPath(); ctx.arc(x, y, 1.5 * OBJ_K, 0, TAU); ctx.fill(); ctx.fillStyle = '#e8b830'; ctx.beginPath(); ctx.arc(x, y, 0.55 * OBJ_K, 0, TAU); ctx.fill(); }
        }
        if (fc < 0.55 && hc >= LV.PLAIN_MIN && hc < 0.66) {                             // кусты на опушках и полянах
          for (let k = Math.floor(1.6 + r()); k > 0; k--) {
            const x = cx + r() * CELL, y = cy + r() * CELL, br = 5 + r() * 4;
            if (ok(x, y, 12)) decorSt.stampBush(ctx, x, y, br, r, OBJ_K * 1.6);
          }
          if (r() < 0.07) { const x = cx + r() * CELL, y = cy + r() * CELL, br = 8 + r() * 5; if (ok(x, y, 12)) drawBoulder(ctx, x, y, br * OBJ_K, r); }
        }
        if (hc >= 0.64 && hc < 0.78 && r() < 0.5) {                                     // осыпи и валуны: только группами у подножия гор (0.67 <= h < 0.73)
          const x = cx + r() * CELL, y = cy + r() * CELL, hp = T.heightAt(x, y), n = 3 + ((r() * 4) | 0), sd = (r() * 4294967296) >>> 0;
          if (hp >= 0.67 && hp < 0.73 && T.dist(x, y) < -14 && water.wdist(x, y) > 12) drawScree(ctx, x, y, n, rng(sd));
        }
        if (fc > 0.15) {                                                                // валежник и пни в лесу
          if (r() < 0.25) { const x = cx + r() * CELL, y = cy + r() * CELL, len = 40 + r() * 40, w = 12 + r() * 5, a = r() * Math.PI; if (ok(x, y, 12)) small(ctx, x, y, () => drawLog(ctx, x, y, len, w, a, r)); }
          if (r() < 0.12) { const x = cx + r() * CELL, y = cy + r() * CELL, sr = 9 + r() * 4; if (ok(x, y, 12)) small(ctx, x, y, () => drawStump(ctx, x, y, sr, r)); }
        }
      }
    }
    ctx.lineCap = 'round';
    for (const [list, col] of [[light, 'rgba(98,116,64,0.6)'], [dark, 'rgba(18,30,12,0.75)']]) {   // пучки травы: один путь на цвет
      ctx.strokeStyle = col; ctx.lineWidth = 1.1 * OBJ_K; ctx.beginPath();
      for (let q = 0; q < list.length; q += 4) {
        const x = list[q], y = list[q + 1], h = list[q + 2];
        for (let b = -1; b <= 1; b++) { ctx.moveTo(x + b * 1.6 * OBJ_K, y); ctx.quadraticCurveTo(x + b * 2.6 * OBJ_K, y - h * 0.6, x + (b * 4 + list[q + 3]) * OBJ_K, y - h); }
      }
      ctx.stroke();
    }
  }

  // плитка рисуется на новом холсте; вызывающий запекает её и освобождает (canvas.width = 0).
  // Деревья в плитку не запекаются: их слой печёт render.js отдельно (запечённый при дальнем виде, живой вблизи).
  const paintTile = t => {
    const px = CHUNK_SPAN * res, cv = mkCanvas(px), ctx = cv.getContext('2d');
    ctx.setTransform(res, 0, 0, res, -t.x * res, -t.y * res);
    base(ctx, t.x, t.y, t.size, 256);
    decor(ctx, t);
    drawMountains(ctx, mount, [t.x - 20, t.y - 20, t.x + t.size + 20, t.y + t.size + 20], true);
    for (const d of t.decals) d(ctx, t);
    return cv;
  };
  // общий вид мира: цвета биомов, горы, реки и дороги (без мелочей), 2048 px или 1024 на слабых телефонах
  const ovDecals = [];
  const paintOverview = () => {
    const px = res >= 2 ? 2048 : 1024, cv = mkCanvas(px), ctx = cv.getContext('2d');
    ctx.setTransform(px / WORLD_W, 0, 0, px / WORLD_H, 0, 0);
    base(ctx, 0, 0, WORLD_W, 1024);
    drawMountains(ctx, mount, [0, 0, WORLD_W, WORLD_H], false);
    for (const d of ovDecals) d(ctx, null);
    return cv;
  };
  // дорисовать на фоне: box = [x0, y0, x1, y1] в мировых координатах или null (весь мир)
  const paint = (box, draw) => {
    for (const t of box ? tilesIn(box[0], box[1], box[2], box[3]) : tiles) { t.decals.push(draw); t.dirty = true; }
    if (!box || box[2] - box[0] > 600 || box[3] - box[1] > 600) { ovDecals.push(draw); map.ovDirty = true; }
  };
  // то же для произвольного набора плиток (дороги: только плитки, которых касаются линии)
  const paintTiles = (list, draw, overview = true) => {
    for (const t of list) { t.decals.push(draw); t.dirty = true; }
    if (overview) { ovDecals.push(draw); map.ovDirty = true; }
  };

  // ---- реки и озёра: каждая плитка рисует те русла и озёра, что в неё попадают; перекрёстки и устья без швов ----
  {
    const buckets = new Map();
    for (const b of bank) for (const t of tilesIn(b.x - 4, b.y - 4, b.x + 4, b.y + 4)) { if (!buckets.has(t)) buckets.set(t, []); buckets.get(t).push(b); }
    for (const t of tiles) {
      const rs = water.rivers.filter(r => r.bb[2] >= t.x - 30 && r.bb[0] <= t.x + t.size + 30 && r.bb[3] >= t.y - 30 && r.bb[1] <= t.y + t.size + 30);
      const ls = water.lakes.filter(l => l.cx + l.R >= t.x - 30 && l.cx - l.R <= t.x + t.size + 30 && l.cy + l.R >= t.y - 30 && l.cy - l.R <= t.y + t.size + 30);
      if (rs.length || ls.length) { const bk = buckets.get(t) || []; t.decals.push(ctx => paintWater(ctx, null, { rivers: rs, lakes: ls }, bk)); }
    }
    ovDecals.push(ctx => paintWater(ctx, null, water, []));
  }
  const mask = document.createElement('canvas');           // маска воды (2048 px на мир): страны не красят воду, границы по ней не идут
  mask.width = mask.height = 2048;
  {
    const q = mask.getContext('2d');
    q.setTransform(2048 / WORLD_W, 0, 0, 2048 / WORLD_H, 0, 0);
    paintMask(q, water, 2.2);
  }

  const map = {
    chunks: tiles, side, span: CHUNK_SPAN, res, paintTile, paintOverview, paint, paintTiles, treesFor, treesIn, cutTrees, cutAlong, tilesIn, tilesAlong, ovDirty: false,
    mask, atlas, land, nav, provinces, T, mountains: mount,
    sea: { bytes: T.seaBytes(), n: T.N },
    geo: { land, water, noise: (x, y) => vnoise(x, y, 5), forestAt: T.forestAt, buildable: T.buildable },
    terrain: { trees: [], logs: [], stumps: [], roads: [], paths: [], towns: [] },
    bank, bankVersion: 0,
    water: { rivers: water.rivers, lakes: water.lakes },
    isWater: water.isWater, canSettle: nav.canSettle, provinceAt, seed,
  };
  return map;
}

// Дороги между столицами одного материка (MST + кольца), A* по суше со сглаживанием Чайкина, один мост на реку.
// Вызывается сразу после появления всех столиц. Между столицами на разных островах и материках дорог нет.
export function foundRoads(map, caps) {
  map.terrain.towns = caps;
  const roads = planRoads(map, caps);
  map.terrain.roads = roads; map.terrain.paths = [];
  const nav = map.nav, lines = roads.lines || [];
  for (const l of lines) for (const p of l.pts) nav.road[nav.cellOf(p[0], p[1])] = 1;      // отряды идут по дорогам и по мостам через реки
  for (const l of lines) map.cutAlong(l.pts.filter((_, i) => i % 2 === 0), TREE_GAP);         // просека вдоль тракта
  for (const c of caps) {                                                                      // и под замком
    const z = CASTLE_HALF + 18;
    map.cutTrees([c[0] - z, c[1] - z, c[0] + z, c[1] + z + 60], t => Math.abs(t.x - c[0]) < z && t.y > c[1] - z && t.y < c[1] + z + 60 && (t.y < c[1] + z || Math.abs(t.x - c[0]) < 30));
  }
  if (lines.length) {
    const draw = (ctx, t) => drawRoads(ctx, roads, t ? [t.x - 10, t.y - 10, t.x + t.size + 10, t.y + t.size + 10] : null);
    const touched = new Set();
    for (const l of lines) for (const t of map.tilesAlong(l.pts.filter((_, i) => i % 4 === 0), ROAD_W_PAD)) touched.add(t);
    map.paintTiles([...touched], draw, true);
  }
  return roads;
}
const ROAD_W_PAD = 40;

// Новый город: расчищаем место под замком и прокладываем дорогу к ближайшему своему городу по суше.
// Если между ними море, дорога не строится (возвращает 0). Старые дороги и их мосты не пересчитываются.
export function addCityRoad(map, at, to) {
  const z = CASTLE_HALF + 18;
  map.terrain.towns.push([at[0], at[1]]);
  map.cutTrees([at[0] - z, at[1] - z, at[0] + z, at[1] + z + 60], t => Math.abs(t.x - at[0]) < z && t.y > at[1] - z && t.y < at[1] + z + 60 && (t.y < at[1] + z || Math.abs(t.x - at[0]) < 30));
  if (!to) return 0;
  const roads = planRoads(map, [[at[0], at[1]], [to[0], to[1]]]), lines = roads.lines || [];
  if (!lines.length) return 0;
  const nav = map.nav;
  for (const l of lines) for (const p of l.pts) nav.road[nav.cellOf(p[0], p[1])] = 1;
  for (const l of lines) map.cutAlong(l.pts.filter((_, i) => i % 2 === 0), TREE_GAP);
  const base = map.terrain.roads;
  for (const r of roads) base.push(r);
  if (base.lines) base.lines.push(...lines); else base.lines = [...lines];
  const draw = (ctx, t) => drawRoads(ctx, roads, t ? [t.x - 10, t.y - 10, t.x + t.size + 10, t.y + t.size + 10] : null);
  const touched = new Set();
  for (const l of lines) for (const t of map.tilesAlong(l.pts.filter((_, i) => i % 4 === 0), ROAD_W_PAD)) touched.add(t);
  map.paintTiles([...touched], draw, true);
  return lines.length;
}
