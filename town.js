// Экран города: рисованная 2D-сцена в стиле референса (вид сверху, тёмный контур, яркие цвета).
// Фон и спрайты зданий рисуются один раз в память, каждый кадр рисуются только анимации
// (лопасти, дым, флаги, вода, солдаты). Логики экономики здесь нет: она в economy.js.
import { ORDER, canUpgrade, totalLevel } from './economy.js?v=400';

export const TW = 1500, TH = 1150;                       // размер сцены в мировых единицах
export const ZONES = {                                    // центр и радиус касания каждой площадки
  castle:   { x: 760,  y: 590, r: 270, top: 250 },
  farm:     { x: 255,  y: 330, r: 344, top: 304 },
  forge:    { x: 235,  y: 690, r: 272, top: 192 },
  sawmill:  { x: 265,  y: 950, r: 304, top: 208 },
  market:   { x: 1235, y: 290, r: 336, top: 264 },
  barracks: { x: 1235, y: 860, r: 352, top: 304 },
};
const OUT = '#1c1710';
const Q = 1.5;                                            // пикселей на единицу мира в кэше

// ---------- рисовальные помощники ----------
function rng(seed) {
  let a = seed >>> 0;
  return () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
function rrect(c, x, y, w, h, r) {
  r = Math.min(r, w / 2, h / 2);
  c.beginPath(); c.moveTo(x + r, y); c.arcTo(x + w, y, x + w, y + h, r); c.arcTo(x + w, y + h, x, y + h, r);
  c.arcTo(x, y + h, x, y, r); c.arcTo(x, y, x + w, y, r); c.closePath();
}
function fs(c, fill, lw = 2.5, stroke = OUT) {
  if (fill) { c.fillStyle = fill; c.fill(); }
  if (lw) { c.lineWidth = lw; c.strokeStyle = stroke; c.lineJoin = 'round'; c.lineCap = 'round'; c.stroke(); }
}
function box(c, x, y, w, h, fill, lw = 2.5, r = 0) { if (r) rrect(c, x, y, w, h, r); else { c.beginPath(); c.rect(x, y, w, h); } fs(c, fill, lw); }
function circ(c, x, y, r, fill, lw = 2.5) { c.beginPath(); c.arc(x, y, r, 0, Math.PI * 2); fs(c, fill, lw); }
function ell(c, x, y, rx, ry, fill, lw = 0, rot = 0) { c.beginPath(); c.ellipse(x, y, rx, ry, rot, 0, Math.PI * 2); fs(c, fill, lw); }
function shade(c, x, y, rx, ry, a = 0.28) { ell(c, x + 5, y + 7, rx, ry, `rgba(15,25,10,${a})`); }
function line(c, pts, col, lw) { c.beginPath(); pts.forEach(([x, y], i) => (i ? c.lineTo(x, y) : c.moveTo(x, y))); c.strokeStyle = col; c.lineWidth = lw; c.lineCap = 'round'; c.lineJoin = 'round'; c.stroke(); }
function speckle(c, x, y, w, h, rnd, n, cols, rmax = 2.4) {
  for (let i = 0; i < n; i++) { c.fillStyle = cols[i % cols.length]; c.beginPath(); c.arc(x + rnd() * w, y + rnd() * h, 0.8 + rnd() * rmax, 0, 7); c.fill(); }
}
const mix = (a, b, t) => a + (b - a) * t;

// ---------- растительность и мелочи ----------
function tree(c, x, y, s, rnd) {
  shade(c, x, y + s * 0.5, s * 1.0, s * 0.55, 0.3);
  const g = [['#2f7a35', '#47a042'], ['#357f3a', '#58b04b'], ['#2b6e30', '#3f9640']][Math.floor(rnd() * 3)];
  circ(c, x - s * 0.45, y + s * 0.15, s * 0.62, g[0], 2.2);
  circ(c, x + s * 0.5, y + s * 0.1, s * 0.6, g[0], 2.2);
  circ(c, x, y - s * 0.3, s * 0.78, g[0], 2.2);
  circ(c, x - s * 0.15, y - s * 0.4, s * 0.5, g[1], 0);
  circ(c, x - s * 0.3, y - s * 0.55, s * 0.2, 'rgba(255,255,255,.18)', 0);
}
function bush(c, x, y, s) { shade(c, x, y + 4, s, s * .5, .25); circ(c, x, y, s, '#3e8d3a', 2); circ(c, x - s * .3, y - s * .3, s * .45, '#58ad4b', 0); }
function rock(c, x, y, s, rnd) {
  shade(c, x, y + s * .3, s, s * .5, .25);
  c.beginPath(); for (let i = 0; i < 7; i++) { const a = i / 7 * 6.283, r = s * (0.8 + rnd() * 0.3); c.lineTo(x + Math.cos(a) * r, y + Math.sin(a) * r * .8); } c.closePath();
  fs(c, '#9a9a94', 2); circ(c, x - s * .25, y - s * .25, s * .35, '#bdbdb5', 0);
}
function barrel(c, x, y, r = 11) { circ(c, x, y, r, '#8b5a2e', 2.2); circ(c, x, y, r * .62, '#a8733c', 1.4); line(c, [[x - r * .55, y], [x + r * .55, y]], '#5d3b1b', 1.6); }
function crate(c, x, y, w, col = '#a9773e') { box(c, x - w / 2, y - w / 2, w, w, col, 2.2); line(c, [[x - w / 2, y - w / 2], [x + w / 2, y + w / 2]], 'rgba(60,35,10,.5)', 1.4); line(c, [[x + w / 2, y - w / 2], [x - w / 2, y + w / 2]], 'rgba(60,35,10,.5)', 1.4); }
function log(c, x, y, len, r = 9) {
  box(c, x - len / 2, y - r, len, r * 2, '#a46f3a', 2.2, r);
  line(c, [[x - len / 2 + r, y - r * .35], [x + len / 2 - r, y - r * .35]], 'rgba(70,40,15,.45)', 1.4);
  circ(c, x + len / 2 - r + 1, y, r - 1.5, '#d9a966', 2); circ(c, x + len / 2 - r + 1, y, r * .5, 'rgba(120,70,25,.55)', 1.2);
}
function pole(c, x, y, h) { line(c, [[x, y], [x, y - h]], '#4b3418', 3.2); }

// ---------- фон: трава, река, тропинки, деревья ----------
function pathPoints() {
  const hub = [760, 862];
  return {
    sawmill: [hub, [600, 905], [470, 925], [350, 950]],
    forge:   [[470, 925], [400, 810], [350, 740], [320, 690]],
    farm:    [[320, 690], [335, 550], [345, 430], [330, 340]],
    barracks:[hub, [900, 905], [1040, 880], [1160, 860]],
    market:  [[760, 330], [860, 285], [980, 280], [1110, 292]],
    bridge:  [[760, 590], [760, 322], [760, 200], [760, 110]],
    south:   [[760, 590], hub],
  };
}
function curve(c, pts) {
  c.beginPath(); c.moveTo(pts[0][0], pts[0][1]);
  for (let i = 1; i < pts.length - 1; i++) { const mx = (pts[i][0] + pts[i + 1][0]) / 2, my = (pts[i][1] + pts[i + 1][1]) / 2; c.quadraticCurveTo(pts[i][0], pts[i][1], mx, my); }
  const l = pts[pts.length - 1]; c.lineTo(l[0], l[1]);
}
function riverY(x) { return 78 + Math.sin(x / 210) * 20 + Math.sin(x / 90 + 1) * 7; }

function buildBackground() {
  const cv = document.createElement('canvas');
  cv.width = Math.round(TW * Q); cv.height = Math.round(TH * Q);
  const c = cv.getContext('2d');
  c.scale(Q, Q);
  const rnd = rng(77);
  // трава: основа, пятна, травинки, цветы
  const g = c.createLinearGradient(0, 0, 0, TH); g.addColorStop(0, '#62ae4a'); g.addColorStop(1, '#58a244');
  c.fillStyle = g; c.fillRect(0, 0, TW, TH);
  for (let i = 0; i < 380; i++) { c.fillStyle = i % 2 ? 'rgba(130,200,80,.13)' : 'rgba(30,90,40,.1)'; c.beginPath(); c.ellipse(rnd() * TW, rnd() * TH, 30 + rnd() * 70, 20 + rnd() * 45, rnd() * 3, 0, 7); c.fill(); }
  for (let i = 0; i < 2600; i++) {
    const x = rnd() * TW, y = rnd() * TH; c.strokeStyle = i % 3 ? '#3f8a38' : '#7cc462'; c.lineWidth = 1.4;
    c.beginPath(); c.moveTo(x - 3, y + 3); c.lineTo(x, y - 3); c.lineTo(x + 3, y + 3); c.stroke();
  }
  for (let i = 0; i < 170; i++) { const x = rnd() * TW, y = rnd() * TH; circ(c, x, y, 2.2, ['#fff3c4', '#ffd84a', '#ff9db4', '#fff'][i % 4], 0); circ(c, x, y, .9, '#d88a1a', 0); }

  // тропинки (рисуются под рекой и зданиями)
  const P = pathPoints();
  const names = ['sawmill', 'forge', 'farm', 'barracks', 'market', 'bridge', 'south'];
  for (const [col, w] of [['#7d5c32', 53], ['#b8935a', 46], ['#c9a56d', 21]]) for (const k of names) { curve(c, P[k]); c.strokeStyle = col; c.lineWidth = w; c.lineCap = 'round'; c.stroke(); }
  for (const k of Object.keys(P)) for (const [x, y] of P[k]) speckle(c, x - 40, y - 40, 80, 80, rnd, 24, ['rgba(110,80,40,.5)', 'rgba(220,190,130,.5)'], 1.6);

  // река сверху
  c.beginPath(); c.moveTo(0, 0);
  for (let x = 0; x <= TW; x += 20) c.lineTo(x, riverY(x) - 46);
  c.lineTo(TW, 0); c.closePath(); c.fillStyle = '#50a243'; c.fill();
  c.beginPath(); for (let x = 0; x <= TW; x += 20) c.lineTo(x, riverY(x) - 40); for (let x = TW; x >= 0; x -= 20) c.lineTo(x, riverY(x) + 42); c.closePath();
  c.fillStyle = '#2c6f9e'; c.fill(); c.lineWidth = 3; c.strokeStyle = OUT; c.stroke();
  c.beginPath(); for (let x = 0; x <= TW; x += 20) c.lineTo(x, riverY(x) - 34); for (let x = TW; x >= 0; x -= 20) c.lineTo(x, riverY(x) + 36); c.closePath();
  const wg = c.createLinearGradient(0, 30, 0, 130); wg.addColorStop(0, '#4aa3d4'); wg.addColorStop(.5, '#3b8ec4'); wg.addColorStop(1, '#2f79ad'); c.fillStyle = wg; c.fill();
  for (let i = 0; i < 70; i++) { const x = rnd() * TW; line(c, [[x, riverY(x) + (rnd() - .5) * 50], [x + 30 + rnd() * 40, riverY(x + 40) + (rnd() - .5) * 50]], 'rgba(255,255,255,.28)', 2); }
  // мост
  const bx = 760, by = riverY(760);
  box(c, bx - 34, by - 62, 68, 124, '#9a6a36', 3);
  for (let k = -56; k <= 56; k += 10) line(c, [[bx - 34, by + k], [bx + 34, by + k]], 'rgba(60,35,10,.6)', 1.6);
  line(c, [[bx - 34, by - 62], [bx - 34, by + 62]], '#4b3418', 5); line(c, [[bx + 34, by - 62], [bx + 34, by + 62]], '#4b3418', 5);
  for (const sy of [-62, -20, 20, 62]) for (const sx of [-34, 34]) circ(c, bx + sx, by + sy, 5, '#6b4a24', 2);

  // камни у воды, кусты и деревья по краям (не на площадках и не на тропинках)
  const free = (x, y, pad) => {
    for (const z of Object.values(ZONES)) if (Math.hypot(x - z.x, y - z.y) < z.r + pad) return false;
    if (Math.abs(y - riverY(x)) < 70) return false;
    for (const k of Object.keys(P)) for (let i = 0; i < P[k].length; i++) { const [px, py] = P[k][i]; if (Math.hypot(x - px, y - py) < 85 + pad * .3) return false; }
    return true;
  };
  const objs = [];
  for (let i = 0; i < 520 && objs.length < 150; i++) {
    const x = rnd() * TW, y = 120 + rnd() * (TH - 120);
    const edge = Math.min(x, TW - x, TH - y) < 170;
    if (!edge && rnd() > 0.2) continue;
    if (free(x, y, 24)) objs.push({ x, y, s: 20 + rnd() * 14, t: rnd() });
  }
  objs.sort((a, b) => a.y - b.y);
  for (const o of objs) { if (o.t < 0.8) tree(c, o.x, o.y, o.s, rnd); else if (o.t < 0.9) bush(c, o.x, o.y, o.s * .6); else rock(c, o.x, o.y, o.s * .5, rnd); }
  for (let i = 0; i < 18; i++) { const x = rnd() * TW; tree(c, x, 12 + rnd() * 25, 26 + rnd() * 8, rnd); }
  // тень на краях
  const vg = c.createRadialGradient(TW / 2, TH / 2, TH * .5, TW / 2, TH / 2, TW * .72); vg.addColorStop(0, 'rgba(0,0,0,0)'); vg.addColorStop(1, 'rgba(0,20,0,.32)');
  c.fillStyle = vg; c.fillRect(0, 0, TW, TH);
  return cv;
}

// ---------- пустая площадка: колышки, верёвка, табличка ----------
function plot(c, w, h, label) {
  const rnd = rng(label.length * 31 + 5);
  c.save();
  shade(c, 0, 0, w / 2, h / 2, 0.2);
  box(c, -w / 2, -h / 2, w, h, '#b99560', 3, 22);
  speckle(c, -w / 2 + 8, -h / 2 + 8, w - 16, h - 16, rnd, 120, ['rgba(120,85,45,.55)', 'rgba(230,205,150,.5)', 'rgba(90,65,35,.4)'], 2.2);
  for (let i = 0; i < 6; i++) rock(c, -w / 2 + 20 + rnd() * (w - 40), -h / 2 + 20 + rnd() * (h - 40), 5 + rnd() * 4, rnd);
  const cs = [[-w / 2 + 14, -h / 2 + 14], [w / 2 - 14, -h / 2 + 14], [w / 2 - 14, h / 2 - 14], [-w / 2 + 14, h / 2 - 14]];
  line(c, [...cs, cs[0]], '#e6d6a8', 3);
  line(c, [...cs, cs[0]], 'rgba(0,0,0,.25)', 1);
  for (const [x, y] of cs) { circ(c, x, y, 7, '#7a5326', 2.4); circ(c, x - 2, y - 2, 3, '#b58a4a', 0); }
  crate(c, w / 2 - 44, h / 2 - 40, 22); box(c, w / 2 - 80, h / 2 - 34, 30, 8, '#c59a5c', 2); box(c, w / 2 - 78, h / 2 - 44, 30, 8, '#b98b4e', 2);
  // табличка на столбе
  pole(c, 0, 14, 26); box(c, -62, -26, 124, 42, '#c89a58', 3, 6);
  line(c, [[-56, -12], [56, -12]], 'rgba(90,55,20,.35)', 1.4); line(c, [[-56, 4], [56, 4]], 'rgba(90,55,20,.35)', 1.4);
  c.font = '700 19px system-ui, sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle';
  c.lineWidth = 4; c.strokeStyle = 'rgba(255,240,200,.9)'; c.strokeText(label, 0, -4); c.fillStyle = '#3a2410'; c.fillText(label, 0, -4);
  c.restore();
}

// ---------- ферма и ветряная мельница ----------
const FARM_FIELDS = [[-105, -95, 118, 160, 'w'], [105, 95, 118, 130, 't'], [5, -95, 118, 160, 'w'], [105, -95, 118, 160, 'w'], [5, 95, 118, 130, 'w']];
function field(c, x, y, w, h, kind, rnd) {
  c.save(); box(c, x - w / 2, y - h / 2, w, h, kind === 'w' ? '#d8a63a' : '#6d4a2b', 3, 5); c.clip();
  if (kind === 'w') {
    for (let i = -w / 2 + 6; i < w / 2; i += 10) { line(c, [[x + i, y - h / 2], [x + i, y + h / 2]], '#b57d22', 2.6); line(c, [[x + i + 4, y - h / 2], [x + i + 4, y + h / 2]], '#f3cf62', 3); }
    for (let k = 0; k < 90; k++) { ell(c, x - w / 2 + 4 + rnd() * (w - 8), y - h / 2 + rnd() * h, 2, 4, rnd() > .5 ? '#ffe083' : '#c58f27', 0); }
  } else {
    for (let j = -h / 2 + 5; j < h / 2; j += 12) { line(c, [[x - w / 2, y + j], [x + w / 2, y + j]], '#4e331c', 4); line(c, [[x - w / 2, y + j + 6], [x + w / 2, y + j + 6]], '#8a6238', 3); }
    for (let k = 0; k < 40; k++) circ(c, x - w / 2 + 6 + rnd() * (w - 12), y - h / 2 + rnd() * h, 1.8, '#79c24a', 0);
  }
  c.restore(); box(c, x - w / 2, y - h / 2, w, h, null, 3, 5);
}
function farmStatic(c, lv) {
  const rnd = rng(11);
  if (lv < 1) return plot(c, 330, 270, 'Ферма');
  const n = Math.min(5, lv + 1);
  for (let i = 0; i < n; i++) { const f = FARM_FIELDS[i]; field(c, f[0], f[1], f[2], f[3], f[4], rnd); }
  // мельница: башня и дверь (лопасти — в анимации)
  const mx = -105, my = 100, s = 1 + (lv - 1) * 0.09;
  shade(c, mx, my + 8, 46 * s, 32 * s, .3);
  circ(c, mx, my, 38 * s, '#b25c3d', 3); circ(c, mx, my, 31 * s, '#c97152', 0);
  for (let a = 0; a < 6.28; a += 0.5) line(c, [[mx + Math.cos(a) * 26 * s, my + Math.sin(a) * 26 * s], [mx + Math.cos(a) * 36 * s, my + Math.sin(a) * 36 * s]], 'rgba(60,25,10,.35)', 1.4);
  circ(c, mx, my, 24 * s, '#8d887d', 2.6); for (let a = 0; a < 6.28; a += 0.785) line(c, [[mx, my], [mx + Math.cos(a) * 24 * s, my + Math.sin(a) * 24 * s]], 'rgba(40,40,40,.4)', 1.4);
  box(c, mx - 7 * s, my + 30 * s, 14 * s, 14 * s, '#5a3a1e', 2.4);
  if (lv >= 2) { // пугало
    pole(c, 205, 80, 0); line(c, [[200, 55], [200, 85]], '#4b3418', 3); line(c, [[188, 63], [212, 63]], '#4b3418', 3);
    circ(c, 200, 50, 7, '#e0c27a', 2); box(c, 192, 52, 16, 4, '#8a2f2f', 1.6);
  }
  if (lv >= 3) for (const [x, y] of [[-160, 190], [-135, 200], [-148, 172]]) { circ(c, x, y, 13, '#e2bd56', 2.4); circ(c, x, y, 8, '#f2d77c', 1.4); circ(c, x, y, 3, '#b58a2a', 0); }
  if (lv >= 4) { // сарай
    box(c, 24, 168, 90, 50, '#a8392c', 3, 3); box(c, 18, 161, 102, 26, '#6b2a20', 3, 3);
    for (let i = 0; i < 6; i++) line(c, [[24 + i * 17, 162], [24 + i * 17, 186]], 'rgba(0,0,0,.28)', 1.4);
    box(c, 56, 194, 24, 22, '#3a2210', 2.4);
  }
  if (lv >= 5) { for (const [x, y] of [[170, 205], [190, 190]]) { box(c, x - 18, y - 10, 36, 20, '#e6c34f', 2.6, 8); line(c, [[x - 10, y - 10], [x - 10, y + 10]], '#a37a1c', 1.6); line(c, [[x + 10, y - 10], [x + 10, y + 10]], '#a37a1c', 1.6); } }
}
function farmAnim(c, lv, t) {
  if (lv < 1) return;
  const n = Math.min(5, lv + 1);
  for (let i = 0; i < n; i++) { // «волна ветра» бежит по пшенице
    const f = FARM_FIELDS[i]; if (f[4] !== 'w') continue;
    c.save(); c.beginPath(); c.rect(f[0] - f[2] / 2, f[1] - f[3] / 2, f[2], f[3]); c.clip();
    const p = ((t * 0.45 + i * .31) % 1) * (f[3] + 60) - 30 - f[3] / 2 + f[1];
    c.fillStyle = 'rgba(255,245,170,.22)'; c.fillRect(f[0] - f[2] / 2, p, f[2], 26); c.restore();
  }
  const mx = -105, my = 100, s = 1 + (lv - 1) * 0.09, a0 = t * 0.9;
  for (let k = 0; k < 4; k++) {
    const a = a0 + k * Math.PI / 2; c.save(); c.translate(mx, my); c.rotate(a);
    box(c, 6, -8 * s, 74 * s, 16 * s, '#ece3c9', 2.4, 1);
    for (let j = 1; j < 5; j++) line(c, [[6 + j * 14 * s, -8 * s], [6 + j * 14 * s, 8 * s]], 'rgba(90,70,40,.55)', 1.4);
    line(c, [[6, 0], [80 * s, 0]], 'rgba(90,70,40,.5)', 1.4); c.restore();
  }
  circ(c, mx, my, 9 * s, '#6b4a24', 2.6); circ(c, mx - 2, my - 2, 3, '#c19a5c', 0);
}

// ---------- лесопилка с водяным колесом ----------
const SAW_WX = 130, SAW_WY = -10;
const streamX = y => SAW_WX + 88 + Math.sin(y / 85) * 16;
function sawStatic(c, lv) {
  const rnd = rng(23);
  if (lv < 1) return plot(c, 300, 230, 'Лесопилка');
  // ручей из родника, мостик под тропинкой
  c.beginPath(); for (let y = -110; y <= 290; y += 15) c.lineTo(streamX(y) - 40, y);
  for (let y = 290; y >= -110; y -= 15) c.lineTo(streamX(y) + 40, y); c.closePath(); fs(c, '#3a8fc4', 3);
  ell(c, streamX(-120), -122, 48, 36, '#3a8fc4', 3); ell(c, streamX(-120) - 8, -128, 22, 14, 'rgba(255,255,255,.18)');
  for (const [dx, dy] of [[-48, -108], [46, -112], [-20, -154], [30, -150]]) rock(c, streamX(-120) + dx, dy, 10, rnd);
  { const by = -42, bx = streamX(by); box(c, bx - 60, by - 22, 120, 44, '#9a6a36', 3, 2); for (let i = -50; i <= 50; i += 10) line(c, [[bx + i, by - 22], [bx + i, by + 22]], 'rgba(60,35,10,.55)', 1.6); line(c, [[bx - 60, by - 22], [bx + 60, by - 22]], '#4b3418', 4); line(c, [[bx - 60, by + 22], [bx + 60, by + 22]], '#4b3418', 4); }
  // навес-сарай
  shade(c, -30, 6, 90, 62, .3);
  box(c, -112, -64, 150, 112, '#7a4e27', 3.2, 4);
  for (let i = 0; i < 8; i++) { box(c, -112, -64 + i * 14, 150, 14, i % 2 ? '#8e5c2e' : '#9c6735', 1.6); }
  line(c, [[-112, -8], [38, -8]], '#3d2511', 4);
  for (let i = 0; i < 6; i++) for (let k = 0; k < 4; k++) line(c, [[-100 + i * 24 + (k % 2) * 8, -60 + k * 28], [-100 + i * 24 + (k % 2) * 8, -44 + k * 28]], 'rgba(40,20,5,.3)', 1.4);
  box(c, 30, -3, SAW_WX - 40, 14, '#5a3a1e', 2.4, 2); // ось к колесу
  // распиловочный стол и доски
  box(c, -92, 66, 82, 20, '#cfa468', 2.4, 2); line(c, [[-92, 74], [-10, 74]], 'rgba(100,60,20,.5)', 1.4); line(c, [[-92, 80], [-10, 80]], 'rgba(100,60,20,.4)', 1.4);
  circ(c, -40, 56, 12, '#b9c0c6', 2.2); for (let a = 0; a < 6.28; a += .52) line(c, [[-40 + Math.cos(a) * 12, 56 + Math.sin(a) * 12], [-40 + Math.cos(a) * 16, 56 + Math.sin(a) * 16]], OUT, 2);
  // брёвна: пирамида, растёт с уровнем
  const rows = Math.min(5, 1 + lv);
  for (let r = 0; r < rows; r++) for (let k = 0; k < rows - r; k++) log(c, -190 + (k + r * .5) * 18 + 40, 110 + r * 17 - 0, 74, 9);
  for (let i = 0; i < Math.min(4, lv); i++) log(c, -150 + (i % 2) * 14, -100 + i * 20, 70, 8);
  if (lv >= 3) { box(c, -10, 100, 70, 36, '#8b5a2e', 2.6, 3); circ(c, 5, 140, 11, '#4b3418', 2.6); circ(c, 48, 140, 11, '#4b3418', 2.6); for (let i = 0; i < 3; i++) log(c, 25, 108 + i * 9, 54, 4.5); }
  if (lv >= 4) { box(c, -170, -190, 110, 70, '#7a4e27', 3.2, 4); for (let i = 0; i < 5; i++) box(c, -170, -190 + i * 14, 110, 14, i % 2 ? '#8e5c2e' : '#9c6735', 1.6); line(c, [[-170, -155], [-60, -155]], '#3d2511', 4); }
  if (lv >= 5) { for (let i = 0; i < 4; i++) box(c, -20 + i * 22, 160, 20, 44, ['#d9b57a', '#cfa468'][i % 2], 2.2, 1); }
  for (let i = 0; i < 5; i++) { const x = -200 + rnd() * 60, y = 190 + rnd() * 50; circ(c, x, y, 7, '#a46f3a', 2.2); circ(c, x, y, 3, '#d9a966', 1.2); }
}
function sawAnim(c, lv, t) {
  if (lv < 1) return;
  const bx = SAW_WX;
  for (let i = 0; i < 18; i++) { // блики течения
    const u = ((t * 0.35 + i * 0.137) % 1), y = -100 + u * 370, x = streamX(y) + ((i * 7) % 5 - 2) * 14;
    line(c, [[x, y], [x + 3, y + 16]], 'rgba(255,255,255,.55)', 2.2);
  }
  c.save(); c.translate(bx, SAW_WY); c.rotate(-t * 1.3);
  circ(c, 0, 0, 42, '#7d5429', 3);
  for (let k = 0; k < 8; k++) { c.save(); c.rotate(k * Math.PI / 4); box(c, 22, -9, 26, 18, '#a56e35', 2.4, 1); line(c, [[0, 0], [24, 0]], '#4b3418', 3.4); c.restore(); }
  circ(c, 0, 0, 12, '#5a3a1e', 2.6); circ(c, -3, -3, 4, '#b58a4a', 0); c.restore();
  // брызги
  for (let i = 0; i < 6; i++) { const u = (t * 1.2 + i / 6) % 1; circ(c, bx + 40 + u * 14, SAW_WY + 36 - u * 22 + Math.sin(i) * 6, 2.4 * (1 - u), `rgba(255,255,255,${.8 - u * .7})`, 0); }
}

// ---------- кузница и рудник ----------
const FORGE_CH = [[-60, -34], [-12, -34], [-40, -66]];
function forgeStatic(c, lv, onlyForge = false) {
  const rnd = rng(31);
  if (lv < 1) return plot(c, 280, 230, 'Кузница');
  if (!onlyForge) {                                       // рудник — только в полной сцене города
  // рудник: скала с входом
  const rx = -105, ry = -90;
  shade(c, rx, ry + 10, 60, 40, .3);
  c.beginPath(); for (let i = 0; i < 12; i++) { const a = i / 12 * 6.283, r = 56 + Math.sin(i * 2.3) * 9; c.lineTo(rx + Math.cos(a) * r, ry + Math.sin(a) * r * .75); } c.closePath(); fs(c, '#8e8b84', 3);
  for (let i = 0; i < 6; i++) circ(c, rx - 30 + rnd() * 60, ry - 26 + rnd() * 40, 6 + rnd() * 7, 'rgba(255,255,255,.14)', 0);
  for (let i = 0; i < 5; i++) circ(c, rx - 25 + rnd() * 50, ry - 20 + rnd() * 36, 3 + rnd() * 2, '#d98a3a', 0);
  c.beginPath(); c.arc(rx, ry + 22, 24, Math.PI, 0); c.lineTo(rx + 24, ry + 38); c.lineTo(rx - 24, ry + 38); c.closePath(); fs(c, '#17120d', 3);
  line(c, [[rx - 26, ry + 38], [rx - 26, ry + 20]], '#7a5326', 6); line(c, [[rx + 26, ry + 38], [rx + 26, ry + 20]], '#7a5326', 6); line(c, [[rx - 30, ry + 20], [rx + 30, ry + 20]], '#7a5326', 6);
  line(c, [[rx - 10, ry + 40], [rx - 10, ry + 80]], '#4b3418', 3); line(c, [[rx + 10, ry + 40], [rx + 10, ry + 80]], '#4b3418', 3);
  for (let k = 0; k < 4; k++) line(c, [[rx - 14, ry + 48 + k * 10], [rx + 14, ry + 48 + k * 10]], '#6b4a24', 3);
  // вагонетка с рудой
  const vx = rx + 2, vy = ry + 92; box(c, vx - 20, vy - 12, 40, 24, '#6c6f78', 2.6, 4); for (let i = 0; i < 7; i++) circ(c, vx - 12 + (i % 4) * 8, vy - 6 + Math.floor(i / 4) * 8, 4.2, ['#d98a3a', '#8e8b84', '#b8643a'][i % 3], 1.4);
  circ(c, vx - 14, vy + 13, 4, '#2a2a2a', 0); circ(c, vx + 14, vy + 13, 4, '#2a2a2a', 0);
  }
  // кирпичная кузница
  const bx = -70, by = -20, bw = 130, bh = 76;
  shade(c, bx + bw / 2, by + bh / 2, bw / 2 + 6, bh / 2, .3);
  box(c, bx, by, bw, bh, '#a9472f', 3.2, 3);
  for (let j = 0; j < 6; j++) { line(c, [[bx, by + 6 + j * 12.5], [bx + bw, by + 6 + j * 12.5]], 'rgba(60,15,5,.5)', 1.5); for (let i = 0; i < 9; i++) line(c, [[bx + (j % 2 ? 8 : 0) + i * 15.5, by + 6 + j * 12.5], [bx + (j % 2 ? 8 : 0) + i * 15.5, by + 18.5 + j * 12.5]], 'rgba(60,15,5,.45)', 1.5); }
  box(c, bx - 6, by - 8, bw + 12, 26, '#53525a', 3, 3); for (let i = 0; i < 12; i++) line(c, [[bx - 4 + i * 11, by - 6], [bx - 4 + i * 11, by + 16]], 'rgba(0,0,0,.28)', 1.4);
  box(c, bx + bw / 2 - 26, by + bh - 40, 52, 38, '#1a0f0a', 3, 3);
  const nch = lv >= 3 ? 3 : lv >= 2 ? 2 : 1;
  for (let i = 0; i < nch; i++) { const [x, y] = FORGE_CH[i]; box(c, x - 9, y - 9, 18, 18, '#3d3a3e', 3, 2); box(c, x - 5, y - 5, 10, 10, '#16151a', 0); }
  // наковальня и инструмент
  const ax = 100, ay = 10; shade(c, ax, ay + 12, 24, 10, .3);
  c.beginPath(); c.moveTo(ax - 26, ay - 8); c.lineTo(ax + 10, ay - 8); c.lineTo(ax + 28, ay - 2); c.lineTo(ax + 10, ay + 2); c.lineTo(ax + 6, ay + 14); c.lineTo(ax - 14, ay + 14); c.lineTo(ax - 10, ay + 2); c.lineTo(ax - 26, ay + 2); c.closePath(); fs(c, '#5a5e66', 3);
  line(c, [[ax - 22, ay - 4], [ax + 6, ay - 4]], 'rgba(255,255,255,.35)', 2);
  line(c, [[ax + 34, ay + 30], [ax + 66, ay + 10]], '#6b4a24', 4); box(c, ax + 58, ay - 2, 20, 14, '#6c6f78', 2.4, 2);
  barrel(c, 108, 62); barrel(c, 130, 78); circ(c, 60, 78, 13, '#2a2a2e', 2.6); circ(c, 70, 70, 9, '#3a3a40', 2);
  if (lv >= 2) { for (let i = 0; i < 4; i++) box(c, -50 + i * 22, 70, 20, 8, '#c8c9d0', 2, 1); }
  if (lv >= 3) { for (let i = 0; i < 6; i++) circ(c, 10 + rnd() * 40, 100 + rnd() * 30, 6 + rnd() * 4, ['#d98a3a', '#8e8b84', '#b8643a'][i % 3], 2); }
  if (lv >= 4) { box(c, 10, -150, 90, 56, '#a9472f', 3, 3); box(c, 4, -158, 102, 22, '#53525a', 3, 3); box(c, 42, -118, 26, 22, '#1a0f0a', 2.6, 2); box(c, 90, -140, 14, 14, '#3d3a3e', 3, 2); }
  if (lv >= 5) { const x2 = 120, y2 = -100; vagon(c, x2, y2); vagon(c, x2 + 36, y2 + 30); }
}
function vagon(c, x, y) { box(c, x - 16, y - 10, 32, 20, '#6c6f78', 2.4, 3); for (let i = 0; i < 5; i++) circ(c, x - 9 + (i % 3) * 8, y - 3 + Math.floor(i / 3) * 7, 3.6, ['#d98a3a', '#8e8b84'][i % 2], 1.2); }
function smoke(c, x, y, t, k) {
  for (let i = 0; i < 6; i++) {
    const u = (t * 0.3 + i / 6 + k * .17) % 1;
    const px = Math.round((x + Math.sin(u * 5 + i) * 6 + u * 22) / 2) * 2, py = Math.round((y - u * 70) / 2) * 2, sz = Math.max(2, Math.round((5 + u * 13) / 2) * 2);
    c.fillStyle = `rgba(${70 + u * 90},${70 + u * 90},${75 + u * 90},${(1 - u) * .62})`; c.fillRect(px - sz / 2, py - sz / 2, sz, sz);
  }
}
// кузница без рудника: для столицы (вызывается из capital-town.js)
export function drawForgeOnly(c, lv = 3) { forgeStatic(c, lv, true); }

function forgeAnim(c, lv, t) {
  if (lv < 1) return;
  const bx = -70, by = -20, bw = 130, bh = 76, fl = 0.8 + Math.sin(t * 17) * .12 + Math.sin(t * 7.3) * .1;
  const g = c.createRadialGradient(bx + bw / 2, by + bh - 20, 2, bx + bw / 2, by + bh - 20, 40 * fl);
  g.addColorStop(0, '#fff2b0'); g.addColorStop(.35, '#ff9a2a'); g.addColorStop(1, 'rgba(255,80,10,0)');
  c.fillStyle = g; c.beginPath(); c.arc(bx + bw / 2, by + bh - 20, 42 * fl, 0, 7); c.fill();
  ell(c, bx + bw / 2, by + bh - 24, 14 * fl, 8 * fl, '#ffd56a', 0);
  const nch = lv >= 3 ? 3 : lv >= 2 ? 2 : 1;
  for (let i = 0; i < nch; i++) smoke(c, FORGE_CH[i][0], FORGE_CH[i][1], t, i);
  const sp = (t * 3) % 1; if (sp < 0.4) for (let i = 0; i < 4; i++) circ(c, 100 + Math.cos(i * 1.7) * sp * 26, 4 - sp * 14 + Math.sin(i * 2.3) * sp * 16, 1.6, '#ffd56a', 0);
}

// ---------- рынок ----------
const TENTS = [[-110, -80], [10, -90], [120, -70], [-120, 40], [-4, 30], [115, 50], [-60, 120], [60, 118], [150, 130]];
const TCOL = [['#c0392b', '#8e2b20'], ['#2f78c2', '#1f4f86'], ['#2fa65a', '#1d7a3f'], ['#e8b923', '#b98a12'], ['#9b59b6', '#6c3a80'], ['#e67e22', '#a85612'], ['#1abc9c', '#12806a'], ['#d6336c', '#9c1f4c'], ['#4263eb', '#2a3fa8']];
function tent(c, x, y, r, a, b) {
  shade(c, x, y + 4, r + 3, r * .8, .28);
  c.save(); c.translate(x, y);
  for (let k = 0; k < 8; k++) { c.beginPath(); c.moveTo(0, 0); c.arc(0, 0, r, k * Math.PI / 4, (k + 1) * Math.PI / 4); c.closePath(); c.fillStyle = k % 2 ? a : b; c.fill(); }
  c.beginPath(); c.arc(0, 0, r, 0, 7); c.lineWidth = 2.6; c.strokeStyle = OUT; c.stroke();
  for (let k = 0; k < 8; k++) line(c, [[0, 0], [Math.cos(k * Math.PI / 4) * r, Math.sin(k * Math.PI / 4) * r]], 'rgba(0,0,0,.28)', 1.2);
  circ(c, 0, 0, 4, '#f2e6c4', 1.8); c.restore();
}
function marketStatic(c, lv) {
  const rnd = rng(41);
  if (lv < 1) return plot(c, 320, 260, 'Рынок');
  const W = 150 + lv * 10, H = 120 + lv * 8;
  box(c, -W - 30, -H - 36, (W + 30) * 2, (H + 36) * 2, '#bd9a62', 3, 40);
  speckle(c, -W - 20, -H - 26, (W + 20) * 2, (H + 26) * 2, rnd, 220, ['rgba(120,85,45,.5)', 'rgba(235,210,155,.55)'], 2.3);
  const n = Math.min(9, 1 + lv * 2);
  // прилавки по верхней кромке
  for (let i = 0; i < Math.min(5, 1 + lv); i++) {
    const x = -W + 20 + i * ((W * 2 - 40) / 4), y = -H - 6;
    box(c, x - 22, y - 16, 44, 34, '#8b5a2e', 2.6, 2);
    for (let s = 0; s < 4; s++) box(c, x - 22 + s * 11, y - 18, 11, 18, s % 2 ? '#f4efe0' : TCOL[i][0], 1.8);
    for (let k = 0; k < 5; k++) circ(c, x - 14 + k * 7, y + 8, 3.6, ['#d6402f', '#f0b429', '#7bc043', '#e8742a'][k % 4], 1.4);
  }
  for (let i = 0; i < n; i++) tent(c, TENTS[i][0] * (W / 160), TENTS[i][1] * (H / 130) + 8, 30, TCOL[i][0], TCOL[i][1]);
  // телеги с товаром и ящики
  box(c, W - 70, H - 4, 52, 28, '#8b5a2e', 2.6, 3); circ(c, W - 58, H + 28, 8, '#4b3418', 2.4); circ(c, W - 30, H + 28, 8, '#4b3418', 2.4);
  for (let k = 0; k < 6; k++) circ(c, W - 62 + k * 8, H + 8, 4.8, ['#d6402f', '#f0b429', '#7bc043'][k % 3], 1.6);
  crate(c, -W + 30, H + 6, 20); crate(c, -W + 56, H + 14, 18); barrel(c, -W + 84, H + 10, 10);
  if (lv >= 4) for (const [x, y] of [[-W + 8, 0], [W - 8, -20]]) { circ(c, x, y, 14, '#f4efe0', 2.6); circ(c, x, y, 7, '#d6402f', 1.6); }
  if (lv >= 5) { for (const [x, y, col] of [[-W - 6, -H - 24, '#d6402f'], [W + 6, -H - 24, '#2f78c2']]) { circ(c, x, y, 40, '#f4efe0', 3); for (let k = 0; k < 10; k++) { c.beginPath(); c.moveTo(x, y); c.arc(x, y, 40, k * Math.PI / 5, (k + 1) * Math.PI / 5); c.closePath(); c.fillStyle = k % 2 ? col : '#f4efe0'; c.fill(); } c.beginPath(); c.arc(x, y, 40, 0, 7); c.lineWidth = 3; c.strokeStyle = OUT; c.stroke(); circ(c, x, y, 5, '#f2e6c4', 2); } }
}
function marketAnim(c, lv, t) {
  if (lv < 1) return;
  const W = 150 + lv * 10, H = 120 + lv * 8, n = Math.min(9, 1 + lv * 2);
  for (let i = 0; i < n; i++) {
    const x = TENTS[i][0] * (W / 160), y = TENTS[i][1] * (H / 130) + 8, w = Math.sin(t * 4 + i * 1.7) * 3;
    line(c, [[x, y], [x, y - 26]], '#3a2a14', 2.2);
    c.beginPath(); c.moveTo(x, y - 26); c.quadraticCurveTo(x + 9, y - 28 + w, x + 18 + w, y - 22); c.quadraticCurveTo(x + 9, y - 21 + w * .5, x, y - 16); c.closePath(); fs(c, TCOL[(i + 3) % 9][0], 1.8);
  }
  const people = 2 + lv * 3;   // покупатели бродят по площади
  for (let i = 0; i < people; i++) {
    const a = t * (0.3 + (i % 4) * .07) + i * 2.1, x = Math.cos(a) * (W - 40) * (0.4 + (i % 5) * .13), y = Math.sin(a * 1.3) * (H - 34) * (0.5 + (i % 3) * .2) + 6;
    shade(c, x, y + 4, 5, 3, .25); circ(c, x, y, 5, ['#e8c9a0', '#d9a77a', '#f0d2b0'][i % 3], 1.8); circ(c, x, y - 1, 5, 'rgba(0,0,0,0)', 0);
    ell(c, x, y + 2, 4.5, 3.6, ['#c0392b', '#2f78c2', '#2fa65a', '#e8b923'][i % 4], 1.4);
  }
}

// ---------- казармы и плац ----------
function hall(c, x, y, w, h, vertical) {
  shade(c, x + w / 2, y + h / 2, w / 2, h / 2, .3);
  box(c, x, y, w, h, '#7d5230', 3.2, 3);
  if (!vertical) { for (let i = 0; i < Math.ceil(h / 13); i++) box(c, x, y + i * 13, w, 13, i % 2 ? '#8d5e37' : '#704a2b', 1.4); line(c, [[x, y + h / 2], [x + w, y + h / 2]], '#3d2511', 4); for (let i = 0; i < w / 22; i++) line(c, [[x + 8 + i * 22, y + 2], [x + 8 + i * 22, y + h - 2]], 'rgba(30,15,5,.22)', 1.4); }
  else { for (let i = 0; i < Math.ceil(w / 13); i++) box(c, x + i * 13, y, 13, h, i % 2 ? '#8d5e37' : '#704a2b', 1.4); line(c, [[x + w / 2, y], [x + w / 2, y + h]], '#3d2511', 4); for (let i = 0; i < h / 22; i++) line(c, [[x + 2, y + 8 + i * 22], [x + w - 2, y + 8 + i * 22]], 'rgba(30,15,5,.22)', 1.4); }
}
function soldier(c, x, y, team = 0, bob = 0) {
  const col = team ? ['#d94a3d', '#7a1d16'] : ['#3b8ce6', '#14406f'];
  line(c, [[x + 3, y - 2 + bob], [x + 3, y - 12 + bob]], '#4b3418', 1.8);
  circ(c, x, y + bob, 5.2, col[0], 1.6); circ(c, x - 1.5, y - 1.5 + bob, 1.9, 'rgba(255,255,255,.65)', 0);
}
const BAR_YARD = { x: -30, y: -10, w: 270, h: 200 };
function barStatic(c, lv) {
  const rnd = rng(53);
  if (lv < 1) return plot(c, 330, 270, 'Казармы');
  const Y = BAR_YARD;
  box(c, Y.x - Y.w / 2, Y.y - Y.h / 2 + 20, Y.w, Y.h, '#b89259', 3, 14);
  speckle(c, Y.x - Y.w / 2 + 6, Y.y - Y.h / 2 + 26, Y.w - 12, Y.h - 12, rnd, 160, ['rgba(120,85,45,.5)', 'rgba(235,210,155,.5)'], 2);
  hall(c, -170, -150, 300, 56, false);
  line(c, [[-170, -122], [130, -122]], '#2d1a0a', 3);
  box(c, -30, -100, 30, 8, '#4b3418', 2, 1);       // дверь
  if (lv >= 3) hall(c, 150, -150, 62, 260, true);
  if (lv >= 5) hall(c, -170, 140, 300, 50, false);
  if (lv >= 2) { // стойки с оружием
    for (let i = 0; i < 4; i++) { box(c, -150 + i * 30, -88, 24, 8, '#5a3a1e', 2, 1); line(c, [[-146 + i * 30, -86], [-146 + i * 30, -106]], '#9aa0a8', 2.4); }
  }
  // мишени и соломенные манекены справа на плацу
  const dum = Math.min(5, 1 + lv);
  for (let i = 0; i < dum; i++) { const x = 95, y = -45 + i * 38; box(c, x - 12, y - 10, 24, 20, '#d9bf6a', 2.4, 8); circ(c, x, y, 8, '#e8d9a0', 1.8); circ(c, x, y, 5, '#d94a3d', 1.4); circ(c, x, y, 2, '#fff', 0); }
  if (lv >= 4) { box(c, -178, 20, 40, 40, '#6b6f78', 3.2, 3); for (let i = 0; i < 4; i++) box(c, -180 + i * 12, 14, 8, 8, '#9aa0a8', 1.6); circ(c, -158, 40, 10, '#5a5d66', 2.4); }
  box(c, -190, -158, 6, 6, '#4b3418', 0); pole(c, -184, -150, 0);
  barrel(c, 170 - (lv >= 3 ? 20 : 0), 130, 10); crate(c, 130, 140, 18);
}
const BAR_BLOB = (() => { const r = rng(91), a = []; for (let i = 0; i < 80; i++) { const ang = r() * 6.283, d = Math.sqrt(r()) * 52; a.push([Math.cos(ang) * d, Math.sin(ang) * d * 1.15, r() * 6.28]); } return a; })();
function barAnim(c, lv, t) {
  if (lv < 1) return;
  const Y = BAR_YARD, rows = Math.min(6, 2 + lv), cols = Math.min(7, 3 + lv);
  for (let r = 0; r < rows; r++) for (let k = 0; k < cols; k++) {
    const x = -105 + k * 24, y = -45 + r * 24, ph = t * 5 + (r + k) * .6;
    soldier(c, x + Math.sin(ph * .5) * 1.2, y, 0, Math.sin(ph) * 1.4);
  }
  if (lv >= 2) { // отряд-«толпа» с ореолом, как на референсе
    const bx = -196, by = 120, n = Math.min(80, 8 + lv * 14);
    for (let i = 0; i < n; i++) { const p = BAR_BLOB[i]; const x = bx + p[0] + Math.sin(t * 2 + p[2]) * 1.5, y = by + p[1] + Math.cos(t * 2.3 + p[2]) * 1.5; soldier(c, x, y, 0, 0); }
    for (let i = 0; i < Math.min(12, n / 4); i++) { const a = i / 12 * 6.283 + Math.sin(t) * .03; c.beginPath(); c.arc(bx + Math.cos(a) * 62, by + Math.sin(a) * 70, 6.5, 0, 7); c.strokeStyle = 'rgba(120,200,255,.8)'; c.lineWidth = 1.6; c.stroke(); }
  }
  for (const [x, y] of [[-184, -150], [186, -150]]) { // знамёна
    const w = Math.sin(t * 4 + x) * 3; line(c, [[x, y + 8], [x, y - 36]], '#3a2a14', 2.6);
    c.beginPath(); c.moveTo(x, y - 36); c.quadraticCurveTo(x + 12, y - 38 + w, x + 24 + w, y - 32); c.lineTo(x + 24 + w, y - 16); c.quadraticCurveTo(x + 12, y - 20 + w, x, y - 14); c.closePath(); fs(c, '#2f78c2', 1.8);
    circ(c, x + 11 + w * .4, y - 25, 3, '#f2e6c4', 0);
  }
}

// ---------- замок ----------
const CAS = [null, { h: 120, k: 46 }, { h: 150, k: 58 }, { h: 185, k: 68 }, { h: 205, k: 80 }];
function crenel(c, x, y, w, h, vertical, n) {
  for (let i = 0; i < n; i++) { const u = (i + .5) / n; if (vertical) box(c, x - 4, y + u * h - 4, 8, 8, '#d3cfc2', 1.6); else box(c, x + u * w - 4, y - 4, 8, 8, '#d3cfc2', 1.6); }
}
function stoneTower(c, x, y, r, roof) {
  shade(c, x, y + 2, r + 3, r, .3);
  circ(c, x, y, r, '#9d998f', 3); circ(c, x, y, r * .78, '#b9b5aa', 2);
  for (let a = 0; a < 6.283; a += 0.5) box(c, x + Math.cos(a) * r * .88 - 3, y + Math.sin(a) * r * .88 - 3, 6, 6, '#cfcbbf', 1.2);
  circ(c, x, y, r * .5, roof, 2.4); for (let a = 0; a < 6.283; a += 0.785) line(c, [[x, y], [x + Math.cos(a) * r * .5, y + Math.sin(a) * r * .5]], 'rgba(0,0,0,.3)', 1.2);
}
function logRing(c, h, gate) { // частокол по периметру квадрата ±h
  const step = 11;
  const put = (x, y) => circ(c, x, y, 6.5, '#8b5a2e', 2.2) || (circ(c, x - 1.5, y - 1.5, 2.6, '#c28a4c', 0));
  for (let i = -h; i <= h; i += step) {
    if (!(gate && Math.abs(i) < 30)) put(i, h);       // юг: есть проём
    if (!(gate && Math.abs(i) < 30)) put(i, -h);      // север: проём
    put(-h, i); put(h, i);
  }
}
function castleStatic(c, lv) {
  const { h, k } = CAS[lv], rnd = rng(61);
  // ров и стена
  const moat = lv >= 3, ring = moat ? h + 26 : h;
  shade(c, 0, 8, ring + 14, ring + 8, .3);
  if (moat) { box(c, -h - 2, -h - 2, (h + 2) * 2, (h + 2) * 2, '#3b86bb', 3, 24); box(c, -h + 30, -h + 30, (h - 30) * 2, (h - 30) * 2, '#5d9c3e', 3, 10); for (let i = 0; i < 40; i++) { const a = rnd() * 4; const x = (a < 1 ? -1 + a * 2 : a < 2 ? 1 : a < 3 ? 1 - (a - 2) * 2 : -1) * (h - 14), y = (a < 1 ? -1 : a < 2 ? -1 + (a - 1) * 2 : a < 3 ? 1 : 1 - (a - 3) * 2) * (h - 14); line(c, [[x - 6, y], [x + 6, y]], 'rgba(255,255,255,.3)', 1.6); } }
  const inner = moat ? h - 30 : h;
  if (!moat) { box(c, -inner, -inner, inner * 2, inner * 2, '#68a845', 3, 6); }
  speckle(c, -inner, -inner, inner * 2, inner * 2, rnd, 90, ['rgba(40,100,40,.4)', 'rgba(160,220,110,.35)'], 2);
  // дорожки двора
  box(c, -17, -inner, 34, inner * 2, '#bd9a62', 0); box(c, -inner, -17, inner * 2, 34, '#bd9a62', 0);
  // мост и ворота
  const gy = moat ? h + 2 : h + 2;
  if (moat) { box(c, -24, h - 34, 48, 62, '#9a6a36', 3, 2); for (let i = 0; i < 6; i++) line(c, [[-24, h - 28 + i * 10], [24, h - 28 + i * 10]], 'rgba(60,35,10,.55)', 1.5); box(c, -24, -h - 2, 48, 36, '#9a6a36', 3, 2); }
  // дома во дворе
  if (lv >= 3) {
    // дома строятся ниже, поверх стены
  } else if (lv === 2) {
    for (const [x, y] of [[-inner + 18, -inner + 24], [inner - 52, inner - 50]]) { box(c, x, y, 34, 26, '#b5452f', 2.8, 2); line(c, [[x, y + 13], [x + 34, y + 13]], '#6b2a1a', 2.4); }
  } else {
    for (const [x, y] of [[-70, 60], [40, 62]]) { box(c, x, y, 30, 24, '#9c6735', 2.8, 2); line(c, [[x, y + 12], [x + 30, y + 12]], '#4b2d12', 2.4); }
    for (let i = 0; i < 3; i++) crate(c, -80 + i * 22, -70, 16);
  }
  // каменная стена вокруг цитадели (с ур.2)
  const wall = k * 1.9;
  if (lv >= 2) {
    box(c, -wall, -wall, wall * 2, wall * 2, '#aaa69b', 3.4, 4); box(c, -wall + 12, -wall + 12, (wall - 12) * 2, (wall - 12) * 2, '#8fb26a', 2.4, 3);
    crenel(c, -wall, -wall, wall * 2, 0, false, 12); crenel(c, -wall, wall, wall * 2, 0, false, 12); crenel(c, -wall, -wall, 0, wall * 2, true, 12); crenel(c, wall, -wall, 0, wall * 2, true, 12);
    box(c, -14, wall - 10, 28, 22, '#4b3320', 2.6, 2); box(c, -14, -wall - 10, 28, 22, '#4b3320', 2.6, 2);
    for (const [sx, sy] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) stoneTower(c, sx * wall, sy * wall, 18 + lv * 2, '#b5452f');
  }
  if (lv >= 3) for (const [sx, sy] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
    const x = sx * (wall - 34) - 12, y = sy * (wall - 34) - 9;
    shade(c, x + 12, y + 9, 12, 9, .3); box(c, x, y, 24, 18, '#b5452f', 2.4, 2); line(c, [[x, y + 9], [x + 24, y + 9]], '#6b2a1a', 2.2);
  }
  // главная башня-донжон
  const kk = lv >= 2 ? k : k * 0.85;
  shade(c, 0, 6, kk + 8, kk + 4, .35);
  box(c, -kk, -kk, kk * 2, kk * 2, '#b9b5aa', 3.4, 3); box(c, -kk * .78, -kk * .78, kk * 1.56, kk * 1.56, '#cfcbbf', 2.4, 2);
  for (let i = 0; i < 10; i++) { const u = -kk + 6 + i * (kk * 2 - 12) / 9; box(c, u - 3.5, -kk - 3.5, 7, 7, '#e0dccf', 1.6); box(c, u - 3.5, kk - 3.5, 7, 7, '#e0dccf', 1.6); box(c, -kk - 3.5, u - 3.5, 7, 7, '#e0dccf', 1.6); box(c, kk - 3.5, u - 3.5, 7, 7, '#e0dccf', 1.6); }
  for (const [sx, sy] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) stoneTower(c, sx * kk, sy * kk, kk * .24, '#b5452f');
  box(c, -kk * .42, -kk * .42, kk * .84, kk * .84, '#8a867c', 2.8, 2); box(c, -kk * .28, -kk * .28, kk * .56, kk * .56, '#a7a398', 2.4, 2);
  if (lv >= 3) { circ(c, 0, 0, kk * .2, '#b5452f', 2.4); }
  box(c, -9, kk - 14, 18, 20, '#3a2210', 2.6, 2);
  // частокол: снаружи
  logRing(c, ring + (moat ? 8 : 0), true);
  if (lv >= 4) { for (const [sx, sy] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) stoneTower(c, sx * (ring + 4), sy * (ring + 4), 28, '#b5452f'); }
  if (lv >= 4) { // требушеты снаружи
    for (const [x, y, fl] of [[ring + 62, 40, 1], [-ring - 62, 40, -1]]) trebuchet(c, x, y, fl);
  }
  if (lv === 3) trebuchet(c, ring + 56, 40, 1);
}
function trebuchet(c, x, y, fl) {
  c.save(); c.translate(x, y); c.scale(fl, 1);
  shade(c, 0, 8, 34, 24, .3);
  line(c, [[-20, -22], [20, 22]], '#4b3418', 5); line(c, [[20, -22], [-20, 22]], '#4b3418', 5);
  box(c, -22, -26, 44, 8, '#8b5a2e', 2.4, 2); box(c, -22, 18, 44, 8, '#8b5a2e', 2.4, 2);
  line(c, [[-6, 0], [-44, -6]], '#6b4a24', 5); circ(c, -48, -6, 7, '#6c6f78', 2.4); line(c, [[-6, 0], [28, 4]], '#6b4a24', 5);
  circ(c, 0, 0, 5, '#2a2a2a', 0); for (let i = 0; i < 4; i++) circ(c, 40 + (i % 2) * 11, 26 + Math.floor(i / 2) * 9 - 6, 6, '#9a9a94', 2); c.restore();
}
function castleAnim(c, lv, t) {
  const { h, k } = CAS[lv], moat = lv >= 3, ring = moat ? h + 26 : h, wall = k * 1.9;
  const flag = (x, y, col, s = 1) => {
    const w = Math.sin(t * 4 + x * .05 + y * .07) * 3 * s; line(c, [[x, y + 4], [x, y - 28 * s]], '#3a2a14', 2.4);
    c.beginPath(); c.moveTo(x, y - 28 * s); c.quadraticCurveTo(x + 10 * s, y - 30 * s + w, x + 22 * s + w, y - 24 * s); c.quadraticCurveTo(x + 10 * s, y - 20 * s + w * .5, x, y - 14 * s); c.closePath(); fs(c, col, 1.8);
  };
  const kk = lv >= 2 ? k : k * 0.85;
  flag(0, 0, '#c8392b', 1.4);
  if (lv >= 2) for (const [sx, sy] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) flag(sx * wall, sy * wall, '#2f78c2', .9);
  if (lv >= 4) for (const [sx, sy] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) flag(sx * (ring + 4), sy * (ring + 4), '#e8b923', 1);
  void kk;
  if (moat) for (let i = 0; i < 12; i++) { const u = ((t * .05 + i / 12) % 1) * 4, s = Math.floor(u), f = u - s, d = h - 14; const pts = [[-d + 2 * d * f, -d], [d, -d + 2 * d * f], [d - 2 * d * f, d], [-d, d - 2 * d * f]][s]; circ(c, pts[0], pts[1], 2.2, 'rgba(255,255,255,.55)', 0); }
  // стража ходит по двору
  const g = lv * 2; for (let i = 0; i < g; i++) { const a = t * .25 + i * 6.283 / g; soldier(c, Math.cos(a) * (wall + 28 + (i % 2) * 14), Math.sin(a) * (wall + 28 + (i % 2) * 14), 0, Math.sin(t * 6 + i) * 1.1); }
}

// ---------- реестр ----------
const KINDS = {
  castle:   { R: 330, draw: (c, lv) => castleStatic(c, Math.max(1, lv)), anim: (c, lv, t) => castleAnim(c, Math.max(1, lv), t) },
  farm:     { R: 432, draw: farmStatic,  anim: farmAnim },
  sawmill:  { R: 464, draw: sawStatic,   anim: sawAnim },
  forge:    { R: 384, draw: forgeStatic, anim: forgeAnim },
  market:   { R: 448, draw: marketStatic, anim: marketAnim },
  barracks: { R: 480, draw: barStatic,   anim: barAnim },
};

// ---------- сцена: камера, ввод, кадр ----------
export function createTown(canvas, onSelect) {
  const ctx = canvas.getContext('2d');
  const cam = { x: ZONES.castle.x, y: ZONES.castle.y, s: 0.8, w: 1, h: 1, dpr: 1 };
  let inTop = 134, inBot = 90, goal = null;   // отступы: сверху панели, снизу меню
  let bg = null, econ = null, city = null, selected = null;
  const cache = new Map();

  const minScale = () => { const cover = Math.max(cam.w / TW, cam.h / TH); return cam.w < cam.h ? Math.min(cover, 0.5) : cover; };   // телефон: можно отдалить, пустое место закрывают панели
  function clamp() {
    cam.s = Math.min(2, Math.max(minScale(), cam.s));
    const hw = cam.w / 2 / cam.s, hh = cam.h / 2 / cam.s;
    cam.x = hw * 2 >= TW ? TW / 2 : Math.min(TW - hw, Math.max(hw, cam.x));
    cam.y = hh * 2 >= TH ? TH / 2 - (inTop - inBot) / 2 / cam.s : Math.min(TH - hh, Math.max(hh, cam.y));
  }
  function sprite(kind, lv) {
    const key = kind + ':' + lv;
    let e = cache.get(key);
    if (!e) {
      for (const k of [...cache.keys()]) if (k.startsWith(kind + ':')) cache.delete(k);   // старый уровень не нужен
      const R = KINDS[kind].R, cv = document.createElement('canvas');
      cv.width = cv.height = Math.round(R * 2 * Q);
      const c = cv.getContext('2d'); c.scale(Q, Q); c.translate(R, R);
      KINDS[kind].draw(c, lv);
      cache.set(key, e = cv);
    }
    return e;
  }

  function resize(w, h, dpr, top = 134, bot = 90) {
    cam.w = w; cam.h = h; cam.dpr = dpr; inTop = top; inBot = bot;
    canvas.width = Math.round(w * dpr); canvas.height = Math.round(h * dpr);
    const first = cam.s === 0.8; if (first) cam.s = Math.max(minScale(), 0.6);
    clamp();
  }
  const toWorld = (sx, sy) => [cam.x + (sx - cam.w / 2) / cam.s, cam.y + (sy - cam.h / 2) / cam.s];
  function zoneAt(wx, wy) {
    let best = null, bd = 1e9;
    for (const [k, z] of Object.entries(ZONES)) { const d = Math.hypot(wx - z.x, wy - z.y); if (d < z.r && d / z.r < bd) { bd = d / z.r; best = k; } }
    return best;
  }
  // выбранная площадка плавно уезжает в видимую часть над карточкой
  function select(k) {
    selected = k; onSelect && onSelect(k);
    if (k) { const z = ZONES[k], sy = (inTop + (cam.h - 380)) / 2; goal = { x: z.x, y: z.y - (sy - cam.h / 2) / cam.s }; } else goal = null;
  }

  // ввод: тащить — панорама, щипок/колесо — масштаб, касание — выбор площадки
  const ptr = new Map(); let pinch = 0, moved = 0, startAt = null;
  canvas.style.touchAction = 'none';
  canvas.addEventListener('pointerdown', e => { goal = null; canvas.setPointerCapture(e.pointerId); ptr.set(e.pointerId, [e.clientX, e.clientY]); if (ptr.size === 1) { moved = 0; startAt = [e.clientX, e.clientY]; } pinch = 0; });
  canvas.addEventListener('pointermove', e => {
    const p = ptr.get(e.pointerId); if (!p) return;
    const nx = e.clientX, ny = e.clientY;
    if (ptr.size === 1) { cam.x -= (nx - p[0]) / cam.s; cam.y -= (ny - p[1]) / cam.s; moved += Math.abs(nx - p[0]) + Math.abs(ny - p[1]); clamp(); }
    ptr.set(e.pointerId, [nx, ny]);
    if (ptr.size === 2) {
      const [a, b] = [...ptr.values()], d = Math.hypot(a[0] - b[0], a[1] - b[1]); moved += 10;
      if (pinch) zoomAt((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, d / pinch); pinch = d;
    }
  });
  const up = e => {
    if (ptr.has(e.pointerId) && ptr.size === 1 && moved < 8 && startAt) { const [wx, wy] = toWorld(e.clientX, e.clientY); select(zoneAt(wx, wy)); }
    ptr.delete(e.pointerId); pinch = 0;
  };
  canvas.addEventListener('pointerup', up); canvas.addEventListener('pointercancel', e => { ptr.delete(e.pointerId); pinch = 0; });
  function zoomAt(sx, sy, f) { const [wx, wy] = toWorld(sx, sy); cam.s *= f; clamp(); cam.x = wx - (sx - cam.w / 2) / cam.s; cam.y = wy - (sy - cam.h / 2) / cam.s; clamp(); }
  canvas.addEventListener('wheel', e => { e.preventDefault(); zoomAt(e.clientX, e.clientY, Math.exp(-e.deltaY * 0.001)); }, { passive: false });

  function badge(c, x, y, text, up, t) {
    c.font = '800 20px system-ui, sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle';
    const w = c.measureText(text).width + 26, bob = up ? Math.sin(t * 5) * 3 : 0;
    rrect(c, x - w / 2, y - 16 + bob, w, 32, 14); fs(c, 'rgba(30,38,24,.92)', 3, '#e8c970');
    c.fillStyle = '#fff3c4'; c.fillText(text, x, y + 1 + bob);
    if (up) { c.beginPath(); c.moveTo(x + w / 2 + 2, y - 12 + bob); c.lineTo(x + w / 2 + 16, y + 4 + bob); c.lineTo(x + w / 2 - 12, y + 4 + bob); c.closePath(); fs(c, '#58d36a', 2.4); }
  }

  function draw(t) {
    if (!econ || !city) return;
    if (!bg) bg = buildBackground();
    if (goal) { cam.x += (goal.x - cam.x) * 0.14; cam.y += (goal.y - cam.y) * 0.14; clamp(); if (Math.abs(goal.x - cam.x) + Math.abs(goal.y - cam.y) < 1) goal = null; }
    const c = ctx, k = cam.s * cam.dpr;
    c.setTransform(k, 0, 0, k, (cam.w / 2 - cam.x * cam.s) * cam.dpr, (cam.h / 2 - cam.y * cam.s) * cam.dpr);
    c.imageSmoothingQuality = 'high';
    c.save(); c.setTransform(1, 0, 0, 1, 0, 0); c.fillStyle = '#2f6a2d'; c.fillRect(0, 0, canvas.width, canvas.height); c.restore();
    c.drawImage(bg, 0, 0, TW, TH);
    // зоны от дальней к ближней, чтобы нижние перекрывали верхние
    const order = Object.keys(ZONES).sort((a, b) => ZONES[a].y - ZONES[b].y);
    for (const kind of order) {
      const z = ZONES[kind], lv = city.lv[kind], R = KINDS[kind].R;
      c.drawImage(sprite(kind, lv), z.x - R, z.y - R, R * 2, R * 2);
      c.save(); c.translate(z.x, z.y); KINDS[kind].anim(c, lv, t); c.restore();
    }
    // нежные тени облаков
    c.fillStyle = 'rgba(10,30,10,.07)';
    for (let i = 0; i < 4; i++) { const x = ((t * 14 + i * 520) % (TW + 600)) - 300, y = 250 + i * 270; c.beginPath(); c.ellipse(x, y, 190, 90, .2, 0, 7); c.fill(); c.beginPath(); c.ellipse(x + 90, y + 40, 130, 70, .1, 0, 7); c.fill(); }
    // выделение и значки уровней
    for (const kind of Object.keys(ZONES)) {
      const z = ZONES[kind], lv = city.lv[kind];
      if (selected === kind) {
        c.save(); c.setLineDash([16, 12]); c.lineDashOffset = -t * 30; c.lineWidth = 5; c.strokeStyle = '#4aa8ff'; c.shadowColor = '#4aa8ff'; c.shadowBlur = 16;
        c.beginPath(); c.ellipse(z.x, z.y, z.r * .9, z.r * .78, 0, 0, 7); c.stroke(); c.restore();
      }
      const can = canUpgrade(econ, city, kind).ok;
      badge(c, z.x, z.y - (kind === 'castle' ? [0, 170, 205, 270, 305][Math.max(1, lv)] : z.top), kind === 'castle' ? `Замок · Ур. ${lv}` : lv ? `Ур. ${lv}` : 'Пусто', can, t);
    }
  }

  return {
    resize, draw, select,
    setData(e, ci) { econ = e; city = e.cities[ci] || e.cities[0]; },
    focusCastle() { cam.x = ZONES.castle.x; cam.y = ZONES.castle.y; cam.s = Math.max(minScale(), 0.6); goal = null; clamp(); },
    toScreen: (wx, wy) => [(wx - cam.x) * cam.s + cam.w / 2, (wy - cam.y) * cam.s + cam.h / 2],
    get selected() { return selected; },
    clearCache() { cache.clear(); },
  };
}

export { totalLevel, ORDER };
