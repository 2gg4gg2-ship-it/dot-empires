// Горы: чёткие граненые хребты и отдельные скальные пики (вид сверху, 2.5D, как на рисованных картах).
// Гребни берутся из самой карты высот: линия rf = 0 шума хребтов (terrain.js) — это и есть линия максимальной высоты.
// Каждый хребет: гребень-ломаная и две стороны. Сторона, обращённая на северо-запад, освещена (#9c968c, блики #b8b2a6),
// юго-восточная в тени (#43474f, трещины #2c2f36). На вершинах h >= 0.85 лежат зубчатые шапки снега (#dce3e8).
// Геометрия считается один раз для seed и целиком хранится в данных, поэтому плитки рисуют её без швов.
// Валуны и осыпи (drawScree) ставятся только группами у подножия (0.67 <= h < 0.73) и вдоль обрывов, склоны остаются чистыми.
import { LV } from './terrain.js';

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
export const MOUNT_H = 0.70;          // горный биом
export const SNOW_H = 0.85;           // снежные шапки
const LIGHT = [-0.62, -0.78];         // направление на источник света (северо-запад)
const LIT = [156, 150, 140], HI = [184, 178, 166], SHADE = [67, 71, 79], CRACK = '#2c2f36', SNOW = [220, 227, 232], SNOW_SH = [150, 162, 180];

function rngOf(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const mix = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
const css = (c, k = 1, a = 1) => `rgba(${Math.round(clamp(c[0] * k, 0, 255))},${Math.round(clamp(c[1] * k, 0, 255))},${Math.round(clamp(c[2] * k, 0, 255))},${a})`;
const litOf = (dx, dy) => { const l = Math.hypot(dx, dy) || 1; return smooth(-0.45, 0.45, (dx * LIGHT[0] + dy * LIGHT[1]) / l); };

// ---------- гребни: нулевая изолиния поля rf (marching squares) ----------
function zeroContours(T, minH) {
  const { f, n, step } = T.ridge;
  const pts = new Map(), nb = new Map();
  const hor = (i, j) => (j * n + i) * 2, ver = (i, j) => (j * n + i) * 2 + 1;
  const point = (id) => {
    let p = pts.get(id);
    if (p) return p;
    const k = id >> 1, i = k % n, j = (k / n) | 0, horiz = !(id & 1);
    const a = f[k], b = horiz ? f[k + 1] : f[k + n], t = a / (a - b);
    p = horiz ? [(i + t) * step, j * step] : [i * step, (j + t) * step];
    pts.set(id, p);
    return p;
  };
  const link = (a, b) => {
    if (!nb.has(a)) nb.set(a, []);
    if (!nb.has(b)) nb.set(b, []);
    nb.get(a).push(b); nb.get(b).push(a);
  };
  for (let j = 0; j < n - 1; j++) for (let i = 0; i < n - 1; i++) {
    if (T.heightAt((i + 0.5) * step, (j + 0.5) * step) < minH) continue;
    const k = j * n + i, a = f[k] > 0, b = f[k + 1] > 0, c = f[k + n + 1] > 0, d = f[k + n] > 0;
    const e = [];
    if (a !== b) e.push(hor(i, j));
    if (b !== c) e.push(ver(i + 1, j));
    if (d !== c) e.push(hor(i, j + 1));
    if (a !== d) e.push(ver(i, j));
    if (e.length === 2) link(e[0], e[1]);
    else if (e.length === 4) {
      if ((f[k] + f[k + 1] + f[k + n] + f[k + n + 1]) > 0) { link(hor(i, j), ver(i, j)); link(ver(i + 1, j), hor(i, j + 1)); }
      else { link(hor(i, j), ver(i + 1, j)); link(hor(i, j + 1), ver(i, j)); }
    }
  }
  const seen = new Set(), lines = [];
  const walk = (start) => {
    const ids = [start];
    seen.add(start);
    for (let cur = start; ;) {
      const nx = nb.get(cur).find(q => !seen.has(q));
      if (nx === undefined) break;
      seen.add(nx); ids.push(nx); cur = nx;
    }
    return ids;
  };
  for (const [id, l] of nb) if (l.length === 1 && !seen.has(id)) lines.push(walk(id));
  for (const [id] of nb) if (!seen.has(id)) lines.push(walk(id));
  return lines.filter(l => l.length > 3).map(l => l.map(point));
}

function chaikin(line) {
  const out = [line[0]];
  for (let i = 0; i + 1 < line.length; i++) {
    const p = line[i], q = line[i + 1];
    out.push([p[0] * 0.75 + q[0] * 0.25, p[1] * 0.75 + q[1] * 0.25], [p[0] * 0.25 + q[0] * 0.75, p[1] * 0.25 + q[1] * 0.75]);
  }
  out.push(line[line.length - 1]);
  return out;
}
function resample(pts, gap) {
  const out = [pts[0]];
  let acc = 0;
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1], b = pts[i], l = Math.hypot(b[0] - a[0], b[1] - a[1]);
    let t = gap - acc;
    while (t <= l) { out.push([a[0] + (b[0] - a[0]) * t / l, a[1] + (b[1] - a[1]) * t / l]); t += gap; }
    acc = l - (t - gap);
  }
  return out;
}

// ---------- сборка массивов ----------
export function buildMountains(T, seed = 1) {
  const hAt = T.heightAt;
  const reach = (x, y, dx, dy, max = 150) => {                 // расстояние от точки до границы гор (h = 0.70)
    let d = 0;
    while (d < max && hAt(x + dx * d, y + dy * d) >= MOUNT_H - 0.004) d += 6;
    return d;
  };
  const massifs = [], scree = [], nodesHash = new Map();
  const hkey = (x, y) => Math.floor(y / 64) * 1000 + Math.floor(x / 64);
  const R = rngOf(seed * 7919 + 11);

  for (const raw of zeroContours(T, 0.62)) {
    const line = resample(chaikin(raw), 22);
    let run = [];
    const flush = () => {
      if (run.length >= 3) makeRidge(run);
      run = [];
    };
    for (const p of line) { if (hAt(p[0], p[1]) >= MOUNT_H + 0.004) run.push(p); else flush(); }
    flush();
  }

  function makeRidge(run) {
    const m = run.length, rnd = rngOf((R() * 4294967296) >>> 0);
    const nodes = [];
    for (let i = 0; i < m; i++) {
      const a = run[Math.max(0, i - 1)], b = run[Math.min(m - 1, i + 1)], tl = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
      const tx = (b[0] - a[0]) / tl, ty = (b[1] - a[1]) / tl, nx = -ty, ny = tx;
      const taper = i === 0 || i === m - 1 ? 0.5 : i === 1 || i === m - 2 ? 0.8 : 1;
      let wl = reach(run[i][0], run[i][1], nx, ny), wr = reach(run[i][0], run[i][1], -nx, -ny);
      wl = clamp(wl, 16, 150) * taper; wr = clamp(wr, 16, 150) * taper;
      nodes.push({ x: run[i][0], y: run[i][1], tx, ty, nx, ny, wl, wr, hh: hAt(run[i][0], run[i][1]) });
    }
    for (let pass = 0; pass < 2; pass++) for (let i = 1; i < m - 1; i++) {       // сглаживание ширины: без острых зубьев в контуре
      nodes[i].wl = (nodes[i - 1].wl + nodes[i].wl * 2 + nodes[i + 1].wl) / 4;
      nodes[i].wr = (nodes[i - 1].wr + nodes[i].wr * 2 + nodes[i + 1].wr) / 4;
    }
    let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
    for (const q of nodes) {
      const lift = (q.hh - 0.68) * 42, zig = (rnd() - 0.5) * 0.14 * Math.min(q.wl, q.wr);
      q.c = [q.x + q.nx * zig, q.y + q.ny * zig - lift];
      const jl = 0.9 + rnd() * 0.1, jr = 0.9 + rnd() * 0.1, mid = 0.42 + rnd() * 0.18;
      q.bl = [q.x + q.nx * q.wl * jl, q.y + q.ny * q.wl * jl];
      q.br = [q.x - q.nx * q.wr * jr, q.y - q.ny * q.wr * jr];
      const sh = (rnd() - 0.5) * 0.16;
      q.ml = [q.c[0] + (q.bl[0] - q.c[0]) * mid + q.tx * q.wl * sh, q.c[1] + (q.bl[1] - q.c[1]) * mid + q.ty * q.wl * sh];
      q.mr = [q.c[0] + (q.br[0] - q.c[0]) * mid - q.tx * q.wr * sh, q.c[1] + (q.br[1] - q.c[1]) * mid - q.ty * q.wr * sh];
      for (const p of [q.c, q.bl, q.br]) { x0 = Math.min(x0, p[0]); y0 = Math.min(y0, p[1]); x1 = Math.max(x1, p[0]); y1 = Math.max(y1, p[1]); }
      const k = hkey(q.x, q.y);
      if (!nodesHash.has(k)) nodesHash.set(k, []);
      nodesHash.get(k).push(q);
      for (const [s, b, nxx, nyy] of [[1, q.bl, q.nx, q.ny], [-1, q.br, -q.nx, -q.ny]]) {      // осыпь у подножия
        if (rnd() < 0.3) scree.push({ x: b[0] + nxx * (3 + rnd() * 9), y: b[1] + nyy * (3 + rnd() * 9), n: 3 + ((rnd() * 4) | 0), seed: (rnd() * 4294967296) >>> 0 });
      }
    }
    massifs.push({ type: 'ridge', nodes, bb: [x0 - 14, y0 - 14, x1 + 24, y1 + 24], cy: (y0 + y1) / 2, seed: (rnd() * 4294967296) >>> 0 });
  }

  // отдельные пики: локальные максимумы вне хребтов
  const near = (x, y, r) => {
    for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) {
      for (const q of nodesHash.get(hkey(x, y) + j * 1000 + i) || []) if (Math.hypot(q.x - x, q.y - y) < r) return true;
    }
    return false;
  };
  const W = T.W, peaks = [];
  for (let gy = 24; gy < W - 24; gy += 28) for (let gx = 24; gx < W - 24; gx += 28) {
    const x = gx + (R() - 0.5) * 20, y = gy + (R() - 0.5) * 20, h0 = hAt(x, y);
    if (h0 < LV.MOUNT + 0.005 || near(x, y, 70)) continue;
    let top = true;
    for (let k = 0; k < 8 && top; k++) { const a = k * Math.PI / 4; if (hAt(x + Math.cos(a) * 42, y + Math.sin(a) * 42) > h0) top = false; }
    if (top) peaks.push([x, y, h0]);
  }
  for (const [x, y, hh] of peaks) {
    const rnd = rngOf((R() * 4294967296) >>> 0), K = 8 + ((rnd() * 3) | 0), ring = [];
    const a0 = rnd() * 6.28, lift = (hh - 0.68) * 42;
    for (let k = 0; k < K; k++) {
      const a = a0 + (k + (rnd() - 0.5) * 0.4) / K * Math.PI * 2, d = clamp(reach(x, y, Math.cos(a), Math.sin(a), 110), 14, 110) * (0.85 + rnd() * 0.15);
      const bx = x + Math.cos(a) * d, by = y + Math.sin(a) * d, mid = 0.4 + rnd() * 0.2, jt = (rnd() - 0.5) * 0.3;
      ring.push({ b: [bx, by], m: [x + (bx - x) * mid - Math.sin(a) * d * jt, y - lift + (by - y + lift) * mid + Math.cos(a) * d * jt], a });
    }
    let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
    for (const q of ring) for (const p of [q.b, q.m]) { x0 = Math.min(x0, p[0]); y0 = Math.min(y0, p[1]); x1 = Math.max(x1, p[0]); y1 = Math.max(y1, p[1]); }
    massifs.push({ type: 'cone', apex: [x, y - lift], hh, ring, bb: [x0 - 14, Math.min(y0, y - lift) - 14, x1 + 24, y1 + 24], cy: y, seed: (rnd() * 4294967296) >>> 0 });
    if (rnd() < 0.5) scree.push({ x: x + (rnd() - 0.5) * 80, y: y + 40 + rnd() * 40, n: 3, seed: (rnd() * 4294967296) >>> 0 });
  }
  massifs.sort((a, b) => a.cy - b.cy);
  return { massifs, scree, peaks: peaks.length };
}

// ---------- рисование ----------
const tri = (ctx, a, b, c, fill, seam) => {
  ctx.beginPath(); ctx.moveTo(a[0], a[1]); ctx.lineTo(b[0], b[1]); ctx.lineTo(c[0], c[1]); ctx.closePath();
  ctx.fillStyle = fill; ctx.fill();
  if (seam) { ctx.strokeStyle = fill; ctx.lineWidth = 0.7; ctx.stroke(); }
};
const rockCol = (lit, k) => css(mix(SHADE, LIT, lit), k);
const snowCol = lit => css(mix(SNOW_SH, SNOW, lit));

function polyPath(ctx, pts) { ctx.beginPath(); pts.forEach((p, i) => (i ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1]))); ctx.closePath(); }

function drawRidge(ctx, m, detail) {
  const N = m.nodes, rnd = rngOf(m.seed), n = N.length;
  const outline = [...N.map(q => q.bl), ...N.map(q => q.br).reverse()];
  ctx.save(); ctx.translate(9, 11); polyPath(ctx, outline); ctx.fillStyle = 'rgba(8,10,12,0.30)'; ctx.fill(); ctx.restore();   // падающая тень вправо-вниз
  for (let i = 0; i + 1 < n; i++) {
    const a = N[i], b = N[i + 1];
    for (const side of [0, 1]) {
      const cB = side ? 'br' : 'bl', cM = side ? 'mr' : 'ml';
      const lit = litOf((a[cB][0] + b[cB][0]) / 2 - (a.c[0] + b.c[0]) / 2, (a[cB][1] + b[cB][1]) / 2 - (a.c[1] + b.c[1]) / 2);
      const f = () => 0.93 + rnd() * 0.14;
      if (detail) {
        tri(ctx, a.c, b.c, b[cM], rockCol(lit, 1.1 * f()), true); tri(ctx, a.c, b[cM], a[cM], rockCol(lit, 1.06 * f()), true);
        tri(ctx, a[cM], b[cM], b[cB], rockCol(lit, 0.9 * f()), true); tri(ctx, a[cM], b[cB], a[cB], rockCol(lit, 0.86 * f()), true);
      } else {
        tri(ctx, a.c, b.c, b[cB], rockCol(lit, 1), false); tri(ctx, a.c, b[cB], a[cB], rockCol(lit, 0.92), false);
      }
    }
  }
  if (detail) {
    ctx.lineCap = ctx.lineJoin = 'round';
    for (let i = 0; i < n; i++) {                                                  // трещины на теневых гранях
      const q = N[i];
      for (const side of [0, 1]) {
        const B = side ? q.br : q.bl;
        if (litOf(B[0] - q.c[0], B[1] - q.c[1]) > 0.4 || rnd() < 0.3) continue;
        const dx = B[0] - q.c[0], dy = B[1] - q.c[1], L = Math.hypot(dx, dy), px = -dy / L, py = dx / L;
        ctx.strokeStyle = CRACK; ctx.lineWidth = 1 + rnd() * 0.8; ctx.beginPath(); ctx.moveTo(q.c[0], q.c[1]);
        for (const t of [0.28, 0.55, 0.9]) { const j = (rnd() - 0.5) * 0.16 * L; ctx.lineTo(q.c[0] + dx * t + px * j, q.c[1] + dy * t + py * j); }
        ctx.stroke();
      }
    }
    ctx.strokeStyle = 'rgba(44,47,54,0.55)'; ctx.lineWidth = 0.8;                  // грани средней линии на тени
    for (const key of ['ml', 'mr']) {
      ctx.beginPath(); N.forEach((q, i) => (i ? ctx.lineTo(q[key][0], q[key][1]) : ctx.moveTo(q[key][0], q[key][1]))); ctx.stroke();
    }
    ctx.strokeStyle = 'rgba(184,178,166,0.55)'; ctx.lineWidth = 0.9;                // блики на освещённых гранях
    for (let i = 0; i + 1 < n; i++) {
      for (const side of [0, 1]) {
        const B = side ? 'br' : 'bl';
        if (litOf(N[i][B][0] - N[i].c[0], N[i][B][1] - N[i].c[1]) < 0.55 || rnd() < 0.4) continue;
        const k = 0.3 + rnd() * 0.3;
        ctx.beginPath(); ctx.moveTo(N[i].c[0] + (N[i][B][0] - N[i].c[0]) * 0.1, N[i].c[1] + (N[i][B][1] - N[i].c[1]) * 0.1);
        ctx.lineTo(N[i + 1].c[0] + (N[i + 1][B][0] - N[i + 1].c[0]) * k, N[i + 1].c[1] + (N[i + 1][B][1] - N[i + 1].c[1]) * k); ctx.stroke();
      }
    }
  }
  // снежные шапки
  for (let i = 0; i + 1 < n; i++) {
    const a = N[i], b = N[i + 1];
    if (a.hh < SNOW_H || b.hh < SNOW_H) continue;
    const ta = i === 0 ? 0.5 : 1, tb = i + 2 === n ? 0.5 : 1;
    const fa = (0.2 + 0.5 * clamp((a.hh - SNOW_H) / 0.12, 0, 1)) * ta, fb = (0.2 + 0.5 * clamp((b.hh - SNOW_H) / 0.12, 0, 1)) * tb;
    for (const side of [0, 1]) {
      const B = side ? 'br' : 'bl';
      const sa = [a.c[0] + (a[B][0] - a.c[0]) * fa, a.c[1] + (a[B][1] - a.c[1]) * fa], sb = [b.c[0] + (b[B][0] - b.c[0]) * fb, b.c[1] + (b[B][1] - b.c[1]) * fb];
      const lit = litOf((sa[0] + sb[0]) / 2 - (a.c[0] + b.c[0]) / 2, (sa[1] + sb[1]) / 2 - (a.c[1] + b.c[1]) / 2);
      const jag = Math.hypot(sa[0] - a.c[0], sa[1] - a.c[1]) * 0.35, poly = [a.c, b.c, sb];
      for (let k = 1; k <= 3; k++) {                                              // зубчатый нижний край
        const t = 1 - k / 4, off = (k % 2 ? 1 : -0.6) * jag * (0.6 + rnd() * 0.6);
        const mx = sb[0] + (sa[0] - sb[0]) * t, my = sb[1] + (sa[1] - sb[1]) * t, dx = a.c[0] - sa[0] + b.c[0] - sb[0], dy = a.c[1] - sa[1] + b.c[1] - sb[1], dl = Math.hypot(dx, dy) || 1;
        poly.push([mx - dx / dl * off * (k % 2 ? 1 : 0.4) - (a.ty) * off * 0.3, my - dy / dl * off * (k % 2 ? 1 : 0.4) + a.tx * off * 0.3]);
      }
      poly.push(sa);
      polyPath(ctx, poly); ctx.fillStyle = snowCol(lit); ctx.fill();
      if (detail) { ctx.strokeStyle = 'rgba(70,80,100,0.35)'; ctx.lineWidth = 0.7; ctx.lineJoin = 'round'; ctx.stroke(); }
    }
  }
  // чёткая линия гребня: тёмная кромка и блик со стороны света
  ctx.lineCap = ctx.lineJoin = 'round';
  ctx.beginPath(); N.forEach((q, i) => (i ? ctx.lineTo(q.c[0], q.c[1]) : ctx.moveTo(q.c[0], q.c[1])));
  ctx.strokeStyle = CRACK; ctx.lineWidth = detail ? 2.2 : 3; ctx.stroke();
  if (detail) {
    const s = N[(n / 2) | 0], lm = litOf(s.bl[0] - s.c[0], s.bl[1] - s.c[1]) > 0.5 ? 1 : -1, o = 0.7 * lm;
    ctx.beginPath(); N.forEach((q, i) => (i ? ctx.lineTo(q.c[0] + q.nx * o, q.c[1] + q.ny * o) : ctx.moveTo(q.c[0] + q.nx * o, q.c[1] + q.ny * o)));
    ctx.strokeStyle = css(HI, 1, 0.9); ctx.lineWidth = 1; ctx.stroke();
    ctx.strokeStyle = 'rgba(30,32,38,0.6)'; ctx.lineWidth = 1.2; polyPath(ctx, outline); ctx.stroke();
  }
}

function drawCone(ctx, m, detail) {
  const A = m.apex, K = m.ring, rnd = rngOf(m.seed), n = K.length;
  ctx.save(); ctx.translate(8, 10); polyPath(ctx, K.map(q => q.b)); ctx.fillStyle = 'rgba(8,10,12,0.30)'; ctx.fill(); ctx.restore();
  for (let k = 0; k < n; k++) {
    const p = K[k], q = K[(k + 1) % n], lit = litOf((p.b[0] + q.b[0]) / 2 - A[0], (p.b[1] + q.b[1]) / 2 - A[1]), f = () => 0.93 + rnd() * 0.14;
    if (detail) {
      tri(ctx, A, p.m, q.m, rockCol(lit, 1.1 * f()), true);
      tri(ctx, p.m, q.m, q.b, rockCol(lit, 0.9 * f()), true); tri(ctx, p.m, q.b, p.b, rockCol(lit, 0.86 * f()), true);
    } else tri(ctx, A, q.b, p.b, rockCol(lit, 1), false);
  }
  if (detail) {
    ctx.lineCap = 'round';
    for (const p of K) {
      const lit = litOf(p.b[0] - A[0], p.b[1] - A[1]);
      ctx.strokeStyle = lit > 0.5 ? css(HI, 1, 0.8) : CRACK; ctx.lineWidth = lit > 0.5 ? 1 : 1.3;
      ctx.beginPath(); ctx.moveTo(A[0], A[1]); ctx.lineTo(p.m[0], p.m[1]); ctx.lineTo(p.b[0] * 0.85 + p.m[0] * 0.15, p.b[1] * 0.85 + p.m[1] * 0.15); ctx.stroke();
    }
  }
  if (m.hh >= SNOW_H) {
    const f = 0.28 + 0.45 * clamp((m.hh - SNOW_H) / 0.12, 0, 1);
    const S = K.map((q, k) => { const g = f * (k % 2 ? 1.25 : 0.8); return [A[0] + (q.b[0] - A[0]) * g, A[1] + (q.b[1] - A[1]) * g]; });
    for (let k = 0; k < n; k++) {
      const lit = litOf((S[k][0] + S[(k + 1) % n][0]) / 2 - A[0], (S[k][1] + S[(k + 1) % n][1]) / 2 - A[1]);
      tri(ctx, A, S[k], S[(k + 1) % n], snowCol(lit), detail);
    }
  }
  ctx.strokeStyle = 'rgba(30,32,38,0.6)'; ctx.lineWidth = detail ? 1.2 : 2; ctx.lineJoin = 'round'; polyPath(ctx, K.map(q => q.b)); ctx.stroke();
}

// группа валунов и уступов с тенью вправо-вниз; sc — масштаб
export function drawScree(ctx, x, y, n, rnd, sc = 1) {
  const rocks = [];
  for (let i = 0; i < n; i++) rocks.push({ x: x + (rnd() - 0.5) * 16 * sc, y: y + (rnd() - 0.5) * 9 * sc, r: (2.6 + rnd() * 4.2) * sc, slab: rnd() < 0.3 });
  rocks.sort((a, b) => a.y - b.y);
  for (const k of rocks) {
    const vs = [], m = k.slab ? 5 : 6, sx = k.slab ? 1.9 : 1;
    for (let i = 0; i < m; i++) { const a = (i / m) * Math.PI * 2 + rnd() * 0.5, d = k.r * (0.75 + rnd() * 0.4); vs.push([k.x + Math.cos(a) * d * sx, k.y + Math.sin(a) * d * (k.slab ? 0.5 : 0.85)]); }
    ctx.save(); ctx.translate(k.r * 0.55, k.r * 0.7); polyPath(ctx, vs); ctx.fillStyle = 'rgba(8,10,12,0.34)'; ctx.fill(); ctx.restore();
    polyPath(ctx, vs); ctx.fillStyle = css(SHADE, 1.05); ctx.fill();
    const lit = vs.filter(p => (p[0] - k.x) * LIGHT[0] + (p[1] - k.y) * LIGHT[1] > -k.r * 0.1);
    if (lit.length > 2) { polyPath(ctx, [...lit, [k.x, k.y]]); ctx.fillStyle = css(LIT, 0.95 + rnd() * 0.1); ctx.fill(); }
    ctx.strokeStyle = 'rgba(44,47,54,0.75)'; ctx.lineWidth = 0.7; ctx.lineJoin = 'round'; polyPath(ctx, vs); ctx.stroke();
    ctx.strokeStyle = css(HI, 1, 0.8); ctx.lineWidth = 0.6; ctx.beginPath(); ctx.moveTo(vs[0][0], vs[0][1]); ctx.lineTo(k.x - k.r * 0.2, k.y - k.r * 0.25); ctx.stroke();
  }
}

// рисует хребты, пики и осыпи, попадающие в box = [x0, y0, x1, y1]; detail = false для общего вида мира
export function drawMountains(ctx, data, box, detail = true) {
  for (const m of data.massifs) {
    if (m.bb[2] < box[0] || m.bb[0] > box[2] || m.bb[3] < box[1] || m.bb[1] > box[3]) continue;
    if (m.type === 'ridge') drawRidge(ctx, m, detail); else drawCone(ctx, m, detail);
  }
  if (!detail) return;
  for (const s of data.scree) {
    if (s.x < box[0] - 20 || s.x > box[2] + 20 || s.y < box[1] - 20 || s.y > box[3] + 20) continue;
    drawScree(ctx, s.x, s.y, s.n, rngOf(s.seed));
  }
}
