import { M } from './proportions.js';
// Укрепления строго сверху (90°, без боковой перспективы): башни-форты, стены, промежуточные башенки, ворота, трещины, дым и руины.
// Все функции рисуют в мировых единицах (1 ед. = 1 px мира) в уже заданной камерой системе координат, ничего не пересчитывают при скролле.
// Основание и стили уровней — по референсу: утрамбованная площадка, тёмный контур, падающая тень вправо-вниз.
const OUT = '#1c1d1f', TAU = Math.PI * 2;
export const FORT_R = M.FORT_R, PAD_R = M.FORT_R + 5;     // башня: диаметр 34 м
export const WALL_W = [0, M.WALL_W, M.WALL_W, M.WALL_W, M.WALL_W, M.WALL_W];   // ширина стены, м (11)
export const TOWER_R = [0, M.TOWER_R, M.TOWER_R, M.TOWER_R, M.TOWER_R, M.TOWER_R];   // радиус промежуточной башенки, м (9)
export const GATE_HALF = 16;                                  // половина длины створок ворот вдоль стены

const mixc = (col, k) => {                                    // осветление (k>0) / затемнение (k<0); принимает #rgb, #rrggbb и rgb(r,g,b)
  let v = null;
  if (typeof col === 'string') {
    const h = col.trim();
    if (h[0] === '#') { const x = h.length === 4 ? h.slice(1).split('').map(d => d + d) : [h.slice(1, 3), h.slice(3, 5), h.slice(5, 7)]; v = x.map(d => parseInt(d, 16)); }
    else { const m = h.match(/\d+(\.\d+)?/g); if (m && m.length >= 3) v = m.slice(0, 3).map(Number); }
  }
  if (!v || v.some(n => !(n >= 0))) v = [128, 128, 128];     // защита: ошибка цвета не должна ломать кадр
  const f = k < 0 ? 0 : 255, a = Math.abs(k);
  return `rgb(${v.map(n => Math.round(n + (f - n) * a)).join(',')})`;
};
const hash = (a, b) => { let h = Math.imul(Math.round(a) ^ 0x9e3779b1, 2654435761) ^ Math.imul(Math.round(b) + 0x7f4a7c15, 1597334677); h ^= h >>> 15; h = Math.imul(h, 2246822519); return ((h ^ (h >>> 13)) >>> 0) / 4294967296; };
const seeded = seed => { let a = seed >>> 0; return () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; };
const line = (c, w = 1.5) => { c.lineWidth = w; c.strokeStyle = OUT; c.lineJoin = 'round'; c.stroke(); };

// конус сверху: сектора светлее/темнее, рёбра золотом
function cone(c, x, y, r, col, ribs) {
  const n = 8;
  for (let i = 0; i < n; i++) {
    c.beginPath(); c.moveTo(x, y); c.arc(x, y, r, (i / n) * TAU, ((i + 1) / n) * TAU); c.closePath();
    c.fillStyle = i % 2 ? mixc(col, -0.22) : mixc(col, 0.12); c.fill();
  }
  if (ribs) { c.strokeStyle = '#e0b84a'; c.lineWidth = Math.max(0.8, r * 0.07); for (let i = 0; i < n; i++) { c.beginPath(); c.moveTo(x, y); c.lineTo(x + Math.cos((i / n) * TAU) * r, y + Math.sin((i / n) * TAU) * r); c.stroke(); } }
  c.beginPath(); c.arc(x, y, r, 0, TAU); line(c, Math.max(1, r * 0.1));
  c.fillStyle = '#e0b84a'; c.beginPath(); c.arc(x, y, Math.max(1, r * 0.13), 0, TAU); c.fill();
}
function merlonRing(c, R, n, mw, md, fill) {
  for (let i = 0; i < n; i++) {
    c.save(); c.rotate((i / n) * TAU);
    c.beginPath(); c.rect(R - md * 0.8, -mw / 2, md, mw); c.fillStyle = fill; c.fill(); line(c, 1);
    c.restore();
  }
}

// ---------- главная башня (форт): статика, кешируется в спрайт ----------
export function drawFortStatic(c, lv, col) {
  const g = c.createRadialGradient(0, 0, 18, 0, 0, PAD_R);                         // утрамбованная площадка с мягким краем
  g.addColorStop(0, 'rgba(110,99,79,0.97)'); g.addColorStop(0.72, 'rgba(110,99,79,0.82)'); g.addColorStop(1, 'rgba(110,99,79,0)');
  c.fillStyle = g; c.beginPath(); c.arc(0, 0, PAD_R, 0, TAU); c.fill();
  c.fillStyle = 'rgba(8,10,6,0.36)'; c.beginPath(); c.ellipse(8, 9, 26, 25, 0, 0, TAU); c.fill();   // тень вправо-вниз
  const R = FORT_R, wood = lv === 1;
  c.beginPath(); c.arc(0, 0, R + 2, 0, TAU); c.fillStyle = wood ? '#5e3b1a' : '#7d7a6c'; c.fill();   // сплошное основание: трава не просвечивает
  if (wood) {                                                                      // Ур. 1: круглый сруб, брёвна по периметру, настил с люком
    const n = 18;
    for (let i = 0; i < n; i++) {
      const a = i / n * TAU, x = Math.cos(a) * (R - 3.4), y = Math.sin(a) * (R - 3.4);
      c.beginPath(); c.arc(x, y, 3.9, 0, TAU); c.fillStyle = i % 2 ? '#6e4522' : '#7c4d25'; c.fill(); line(c, 0.9);
      c.beginPath(); c.arc(x - 0.9, y - 1, 1.3, 0, TAU); c.fillStyle = 'rgba(190,130,70,0.55)'; c.fill();     // блик торца
    }
    const fr = R - 7.2;
    c.save(); c.beginPath(); c.arc(0, 0, fr, 0, TAU); c.clip();
    c.fillStyle = '#6e5036'; c.fillRect(-fr, -fr, fr * 2, fr * 2);
    c.strokeStyle = 'rgba(40,26,14,0.6)'; c.lineWidth = 0.9;
    for (let x = -fr; x < fr; x += 3.6) { c.beginPath(); c.moveTo(x, -fr); c.lineTo(x, fr); c.stroke(); }
    c.restore();
    c.beginPath(); c.arc(0, 0, fr, 0, TAU); line(c, 1);
    c.fillStyle = '#4a321c'; c.fillRect(-4, -4, 8, 8); c.lineWidth = 1; c.strokeStyle = OUT; c.strokeRect(-4, -4, 8, 8);          // люк
    c.beginPath(); c.arc(0, 0, 1.2, 0, TAU); c.fillStyle = '#3a3f45'; c.fill();
    return;
  }
  const stone = '#8c867c', rg = c.createRadialGradient(-8, -8, 3, 0, 0, R);        // каменное кольцо с объёмом сверху-слева
  rg.addColorStop(0, mixc(stone, 0.16)); rg.addColorStop(1, mixc(stone, -0.2));
  c.beginPath(); c.arc(0, 0, R, 0, TAU); c.fillStyle = rg; c.fill();
  c.strokeStyle = '#3d3a35'; c.lineWidth = 0.8;                                    // кладка: кольцевые и радиальные швы
  const rings = lv >= 3 ? [R * 0.9, R * 0.78, R * 0.66] : [R * 0.88, R * 0.72];
  for (const r of rings) { c.beginPath(); c.arc(0, 0, r, 0, TAU); c.stroke(); }
  rings.forEach((r, k) => { const m = 18 + k * 2; for (let i = 0; i < m; i++) { const a = (i + (k % 2) * 0.5) / m * TAU, r0 = k ? rings[k - 1] : R, r1 = r; c.beginPath(); c.moveTo(Math.cos(a) * r0, Math.sin(a) * r0); c.lineTo(Math.cos(a) * r1, Math.sin(a) * r1); c.stroke(); } });
  const mn = lv === 2 ? 12 : lv === 3 ? 10 : 12;
  merlonRing(c, R, mn, lv === 3 ? 8 : 7, lv === 3 ? 7 : 6, mixc('#8c867c', lv >= 3 ? 0.12 : 0.04));
  for (let i = 0; i < mn; i++) { const a = i / mn * TAU; c.save(); c.rotate(a); c.fillStyle = 'rgba(255,255,255,0.22)'; c.fillRect(R - (lv === 3 ? 5.6 : 4.8), -(lv === 3 ? 4 : 3.5), 1.6, lv === 3 ? 8 : 7); c.restore(); }   // фаска сверху
  c.beginPath(); c.arc(0, 0, R, 0, TAU); line(c, 1.5);
  const fr = R - 7;                                                                // площадка внутри
  c.save(); c.beginPath(); c.arc(0, 0, fr, 0, TAU); c.clip();
  c.fillStyle = lv === 2 ? '#7a5c3a' : '#6e6a63'; c.fillRect(-fr, -fr, fr * 2, fr * 2);   // Ур. 2: деревянный настил
  c.strokeStyle = 'rgba(30,22,12,0.5)'; c.lineWidth = 0.8;
  for (let x = -fr; x < fr; x += 3.8) { c.beginPath(); c.moveTo(x, -fr); c.lineTo(x, fr); c.stroke(); }
  c.restore();
  c.beginPath(); c.arc(0, 0, fr, 0, TAU); line(c, 1);
  if (lv >= 4) {                                                                   // 4 угловые малые башенки r 6 с мини-крышами в цвет страны
    for (const [sx, sy] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
      const x = sx * R * 0.72, y = sy * R * 0.72;
      c.fillStyle = 'rgba(8,10,6,0.3)'; c.beginPath(); c.arc(x + 2.4, y + 3, 6.6, 0, TAU); c.fill();
      c.save(); c.translate(x, y);
      c.beginPath(); c.arc(0, 0, 6, 0, TAU); c.fillStyle = '#8a8478'; c.fill(); line(c, 1.2);
      merlonRing(c, 6, 7, 3, 2.6, '#9a948a');
      cone(c, 0, 0, 4.2, col, false);
      c.restore();
    }
  }
  const cr = lv === 2 ? 10 : lv === 3 ? 12 : 14;                                   // шатровая крыша в цвет страны
  cone(c, 0, 0, cr, col, lv >= 3);
  if (lv >= 3) { c.beginPath(); c.arc(0, 0, cr, 0, TAU); c.strokeStyle = '#e0b84a'; c.lineWidth = 1.6; c.stroke(); line(c, 0.6); }   // золотой обод
}

// ---------- живые детали: флаг, баллиста, дым ----------
export function flag(c, x, y, col, t, s = 1) {
  // шест с полотнищем в цвет страны: хорошо виден над башней (высота ~22, полотнище ~16 × 9)
  const h = 22 * s, w = Math.sin(t * 3 + x * 0.3) * 2 * s, top = y - h;
  c.fillStyle = 'rgba(0,0,0,0.28)'; c.beginPath(); c.ellipse(x + 3, y + 1.5, 3.5 * s, 2 * s, 0, 0, TAU); c.fill();
  c.strokeStyle = OUT; c.lineWidth = 2.6 * s; c.lineCap = 'round'; c.beginPath(); c.moveTo(x, y); c.lineTo(x, top); c.stroke();
  c.strokeStyle = '#3b2a1a'; c.lineWidth = 2 * s; c.beginPath(); c.moveTo(x, y); c.lineTo(x, top); c.stroke();
  c.beginPath(); c.moveTo(x, top); c.quadraticCurveTo(x + 8 * s, top - 2 * s + w, x + 16 * s, top + 1 * s + w);
  c.lineTo(x + 14 * s, top + 4.5 * s + w); c.lineTo(x + 16 * s, top + 9 * s + w); c.quadraticCurveTo(x + 8 * s, top + 7 * s + w * 0.6, x, top + 9 * s); c.closePath();
  c.fillStyle = col; c.fill(); c.lineWidth = 1.1 * s; c.strokeStyle = '#1c1d1f'; c.lineJoin = 'round'; c.stroke();
  c.fillStyle = '#e0b84a'; c.beginPath(); c.arc(x, top - 0.5 * s, 1.8 * s, 0, TAU); c.fill();
}
function ballista(c, aim) {
  c.save(); c.rotate(aim);
  c.fillStyle = 'rgba(0,0,0,0.3)'; c.beginPath(); c.ellipse(2, 2.5, 10, 7, 0, 0, TAU); c.fill();
  c.strokeStyle = '#4a3220'; c.lineWidth = 2.6; c.lineCap = 'round';                       // дуга лука
  c.beginPath(); c.moveTo(4, -10); c.quadraticCurveTo(-3, 0, 4, 10); c.stroke();
  c.strokeStyle = '#d8d2c0'; c.lineWidth = 0.7; c.beginPath(); c.moveTo(4, -10); c.lineTo(-4, 0); c.lineTo(4, 10); c.stroke();    // тетива
  c.fillStyle = '#7a5a38'; c.fillRect(-9, -1.8, 18, 3.6); c.lineWidth = 0.9; c.strokeStyle = OUT; c.strokeRect(-9, -1.8, 18, 3.6);    // ложе
  c.fillStyle = '#44474c'; for (const x of [-5, 0, 5]) c.fillRect(x - 0.9, -2.1, 1.8, 4.2);                                             // железная оковка
  c.fillStyle = '#b4b8bd'; c.beginPath(); c.moveTo(9, 0); c.lineTo(5, -1.4); c.lineTo(5, 1.4); c.closePath(); c.fill();                 // болт
  c.restore();
  c.fillStyle = '#5a4128'; c.beginPath(); c.arc(0, 0, 2.6, 0, TAU); c.fill(); c.lineWidth = 0.9; c.strokeStyle = OUT; c.stroke();
}
export function smoke(c, t, seed, n, size = 1) {
  for (let i = 0; i < n; i++) {
    const u = (t * 0.22 + i / n + hash(seed, i)) % 1, x = Math.sin(u * 5 + i * 1.7) * 3.5 * size + u * 8, y = -u * 30 * size, r = (3 + u * 7) * size;
    c.fillStyle = `rgba(${52 + u * 50},${50 + u * 50},${48 + u * 50},${(1 - u) * 0.55})`; c.beginPath(); c.arc(x, y, r, 0, TAU); c.fill();
  }
}
export function cracks(c, seed, R, n) {
  const r = seeded(seed); c.strokeStyle = 'rgba(16,14,12,0.85)'; c.lineWidth = 1.1; c.lineCap = 'round';
  for (let i = 0; i < n; i++) {
    let a = r() * TAU, d = R * (0.2 + r() * 0.3), x = Math.cos(a) * d, y = Math.sin(a) * d;
    c.beginPath(); c.moveTo(x, y);
    for (let k = 0; k < 3; k++) { a += (r() - 0.5) * 1.4; x += Math.cos(a) * R * 0.3; y += Math.sin(a) * R * 0.3; c.lineTo(x, y); }
    c.stroke();
  }
}
// динамический слой форта: флаг, баллиста (ур. 4, наводится на цель), трещины и дым при HP < 50 %
export function drawFortLive(c, lv, col, t, aim, hpFrac, seed) {
  if (lv === 4) ballista(c, aim);
  flag(c, 0, 0, lv === 1 ? '#8a97a8' : col, t, lv >= 4 ? 1.15 : 1);
  if (hpFrac < 0.5) { cracks(c, seed, FORT_R, 5); smoke(c, t, seed, 4, 0.9); }
}
// руины форта: тёмная гарь, обломки кладки, щебень и дым
export function drawFortRuins(c, t, seed) {
  const r = seeded(seed);
  const g = c.createRadialGradient(0, 0, 4, 0, 0, PAD_R); g.addColorStop(0, 'rgba(110,99,79,0.95)'); g.addColorStop(1, 'rgba(110,99,79,0)');
  c.fillStyle = g; c.beginPath(); c.arc(0, 0, PAD_R, 0, TAU); c.fill();
  c.fillStyle = 'rgba(24,20,16,0.6)'; c.beginPath(); c.arc(0, 0, 15, 0, TAU); c.fill();
  for (let i = 0; i < 16; i++) {
    const a = (i / 16) * TAU + r() * 0.3, d = 13 + r() * 10, x = Math.cos(a) * d, y = Math.sin(a) * d, s = 3 + r() * 4;
    c.beginPath(); for (let k = 0; k < 5; k++) { const q = (k / 5) * TAU + r() * 0.6, p = s * (0.7 + r() * 0.5); c[k ? 'lineTo' : 'moveTo'](x + Math.cos(q) * p, y + Math.sin(q) * p); } c.closePath();
    c.fillStyle = i % 3 ? '#7a756d' : '#5e5a53'; c.fill(); line(c, 1);
  }
  for (let i = 0; i < 26; i++) { const a = r() * TAU, d = r() * 26; c.fillStyle = r() > 0.5 ? '#8a857b' : '#4c4943'; c.fillRect(Math.cos(a) * d, Math.sin(a) * d, 1.4, 1.4); }
  smoke(c, t, seed, 5, 1);
}

// ---------- стены ----------
// пролёт (непрерывный отрезок живых сегментов) сверху. outer — знак нормали «наружу» (+1/−1); d0 — расстояние начала от точки a стены
export function drawWallRun(c, lv, ax, ay, bx, by, outer, d0, segLen) {
  const L = Math.hypot(bx - ax, by - ay); if (L < 0.5) return;
  const ux = (bx - ax) / L, uy = (by - ay) / L, nx = -uy * outer, ny = ux * outer, hw = WALL_W[lv] / 2;
  const P = (d, o) => [ax + ux * d + nx * o, ay + uy * d + ny * o];
  const quad = (d0_, d1_, o0, o1) => { const a = P(d0_, o0), b = P(d1_, o0), cc = P(d1_, o1), e = P(d0_, o1); c.beginPath(); c.moveTo(a[0], a[1]); c.lineTo(b[0], b[1]); c.lineTo(cc[0], cc[1]); c.lineTo(e[0], e[1]); c.closePath(); };
  const body = lv === 1 ? '#6e5036' : lv === 5 ? '#595650' : '#7a756d', top = lv === 5 ? '#6b6760' : '#99938a';
  quad(0, L, -hw, hw); c.fillStyle = body; c.fill();
  if (lv === 1) {                                                              // частокол: доски поперёк, каменные опоры на стыках сегментов
    c.strokeStyle = 'rgba(40,26,14,0.6)'; c.lineWidth = 0.8;
    for (let d = 2.5; d < L; d += 5) { const a = P(d, -hw), b = P(d, hw); c.beginPath(); c.moveTo(a[0], a[1]); c.lineTo(b[0], b[1]); c.stroke(); }
  } else {                                                                     // каменная дорожка дозорных и поперечные швы плит
    quad(0, L, -hw * 0.42, hw * 0.42); c.fillStyle = top; c.fill();
    c.strokeStyle = 'rgba(30,28,26,0.35)'; c.lineWidth = 0.7;
    for (let d = 3; d < L; d += 6) { const a = P(d, -hw * 0.42), b = P(d, hw * 0.42); c.beginPath(); c.moveTo(a[0], a[1]); c.lineTo(b[0], b[1]); c.stroke(); }
  }
  quad(0, L, -hw, hw); line(c, 1.2);
  if (lv >= 3) {                                                               // зубцы-мерлоны по внешнему краю (шаг строго вдоль стены)
    const n = Math.max(1, Math.floor(L / 6.4)), st = L / n;
    for (let i = 0; i < n; i++) { const d = st * (i + 0.5); quad(d - 1.6, d + 1.6, hw - 0.4, hw + 2.4); c.fillStyle = lv === 5 ? '#77736b' : '#99938a'; c.fill(); line(c, 0.9); }
  }
  if (lv >= 4) {                                                               // деревянно-железные колья наружу
    const n = Math.max(1, Math.floor(L / 4.6)), st = L / n;
    for (let i = 0; i < n; i++) {
      const d = st * (i + 0.5), a = P(d - 1.1, hw + 2.4), b = P(d + 1.1, hw + 2.4), tip = P(d, hw + 6.4), m = P(d, hw + 5);
      c.beginPath(); c.moveTo(a[0], a[1]); c.lineTo(tip[0], tip[1]); c.lineTo(b[0], b[1]); c.closePath(); c.fillStyle = '#594028'; c.fill(); line(c, 0.7);
      c.beginPath(); c.moveTo(m[0] - 0.6 * nx - 0.8 * ux, m[1] - 0.6 * ny - 0.8 * uy); c.lineTo(tip[0], tip[1]); c.lineTo(m[0] - 0.6 * nx + 0.8 * ux, m[1] - 0.6 * ny + 0.8 * uy); c.closePath(); c.fillStyle = '#b4b8bd'; c.fill();
    }
  }
  if (lv === 5) {                                                              // золотые акценты по кромкам
    c.strokeStyle = '#d6b04a'; c.lineWidth = 0.9;
    for (const o of [-hw + 1.3, hw - 1.3]) { const a = P(0, o), b = P(L, o); c.beginPath(); c.moveTo(a[0], a[1]); c.lineTo(b[0], b[1]); c.stroke(); }
  }
  const k0 = Math.ceil(d0 / segLen - 1e-6), k1 = Math.floor((d0 + L) / segLen + 1e-6);   // каменные опоры на стыках сегментов
  for (let k = k0; k <= k1; k++) {
    const d = k * segLen - d0; if (d < -0.1 || d > L + 0.1) continue;
    const dd = Math.max(1.8, Math.min(L - 1.8, d));
    quad(dd - 1.8, dd + 1.8, -hw - 0.8, hw + 0.8); c.fillStyle = lv === 1 ? '#7a756d' : mixc(body, -0.12); c.fill(); line(c, 1);
    if (lv === 5) { const q = P(dd, 0); c.fillStyle = '#e0b84a'; c.beginPath(); c.arc(q[0], q[1], 1, 0, TAU); c.fill(); }
  }
}
// тень пролёта, падает вправо-вниз
export function wallShadow(c, lv, ax, ay, bx, by) {
  c.lineCap = 'butt'; c.lineWidth = WALL_W[lv] + 1; c.strokeStyle = 'rgba(0,0,0,0.3)';
  c.beginPath(); c.moveTo(ax + 3.5, ay + 4.5); c.lineTo(bx + 3.5, by + 4.5); c.stroke();
}
// пламя жаровни
function brazier(c, x, y, t, seed) {
  c.fillStyle = '#2a2b2e'; c.beginPath(); c.arc(x, y, 3.2, 0, TAU); c.fill(); c.strokeStyle = '#d6b04a'; c.lineWidth = 0.8; c.stroke();
  const f = 0.8 + Math.sin(t * 13 + seed) * 0.15 + Math.sin(t * 7.3 + seed * 2) * 0.1;
  const g = c.createRadialGradient(x, y, 0.4, x, y, 4.6 * f); g.addColorStop(0, '#fff2b0'); g.addColorStop(0.45, '#ff9a2a'); g.addColorStop(1, 'rgba(255,80,10,0)');
  c.fillStyle = g; c.beginPath(); c.arc(x, y, 4.6 * f, 0, TAU); c.fill();
}
// промежуточная башенка стены
export function drawWallTower(c, lv, x, y, col, t, hpFrac = 1) {
  const r = TOWER_R[lv];
  c.fillStyle = 'rgba(8,10,6,0.34)'; c.beginPath(); c.ellipse(x + 3, y + 3.6, r + 1.2, r, 0, 0, TAU); c.fill();
  c.save(); c.translate(x, y);
  c.beginPath(); c.arc(0, 0, r, 0, TAU); c.fillStyle = lv === 5 ? '#595650' : '#807a70'; c.fill();
  if (lv <= 3) merlonRing(c, r, lv === 3 ? 9 : 8, lv === 3 ? 3.6 : 3.2, 2.8, '#99938a');
  c.beginPath(); c.arc(0, 0, r * 0.62, 0, TAU); c.fillStyle = lv === 1 ? '#6e5036' : '#6a665e'; c.fill(); line(c, 0.9);
  if (lv === 4) cone(c, 0, 0, r - 1.2, col, false);
  if (lv === 5) brazier(c, 0, 0, t, x + y);
  c.beginPath(); c.arc(0, 0, r, 0, TAU); line(c, 1.3);
  if (lv === 1) flag(c, 0, 0, col, t, 0.7);
  if (hpFrac < 0.5) cracks(c, Math.round(x * 7 + y), r, 2);
  c.restore();
}
// ворота: две деревянные створки с железными полосами между двумя башнями с жаровнями; ux,uy — направление стены
export function drawGateTop(c, lv, x, y, ux, uy, col, t, hpFrac, open) {
  const ang = Math.atan2(uy, ux), hw = WALL_W[lv] / 2 + 1.5, side = GATE_HALF;
  c.save(); c.translate(x, y); c.rotate(ang);
  c.fillStyle = 'rgba(0,0,0,0.3)'; c.fillRect(-side + 3, -hw + 4, side * 2, hw * 2);
  c.fillStyle = lv === 5 ? '#595650' : '#7a756d'; c.fillRect(-side, -hw, side * 2, hw * 2); c.lineWidth = 1.3; c.strokeStyle = OUT; c.strokeRect(-side, -hw, side * 2, hw * 2);
  for (const s of [-1, 1]) {                                                  // створки
    const x0 = s < 0 ? -side + 3 : 1, wd = side - 4;
    c.fillStyle = '#6e5036'; c.fillRect(x0, -hw + 1.2, wd, hw * 2 - 2.4);
    c.strokeStyle = 'rgba(40,26,14,0.6)'; c.lineWidth = 0.7; for (let d = 2; d < wd; d += 3) { c.beginPath(); c.moveTo(x0 + d, -hw + 1.2); c.lineTo(x0 + d, hw - 1.2); c.stroke(); }
    c.fillStyle = '#2f3134'; for (const o of [-hw * 0.55, hw * 0.55]) c.fillRect(x0, o - 0.9, wd, 1.8);   // железные полосы
    c.lineWidth = 0.9; c.strokeStyle = OUT; c.strokeRect(x0, -hw + 1.2, wd, hw * 2 - 2.4);
  }
  c.fillStyle = '#2a2b2e'; c.fillRect(-0.8, -hw, 1.6, hw * 2);
  if (lv === 5) { c.strokeStyle = '#d6b04a'; c.lineWidth = 0.9; c.strokeRect(-side + 1, -hw + 1, side * 2 - 2, hw * 2 - 2); }
  c.restore();
  for (const s of [-1, 1]) {                                                  // башни с жаровнями по краям
    const tx = x + Math.cos(ang) * (side + 6) * s, ty = y + Math.sin(ang) * (side + 6) * s, r = 8.5;
    c.fillStyle = 'rgba(8,10,6,0.34)'; c.beginPath(); c.ellipse(tx + 3, ty + 3.6, r + 1, r, 0, 0, TAU); c.fill();
    c.beginPath(); c.arc(tx, ty, r, 0, TAU); c.fillStyle = lv === 5 ? '#595650' : '#807a70'; c.fill();
    c.beginPath(); c.arc(tx, ty, r * 0.62, 0, TAU); c.fillStyle = '#6a665e'; c.fill(); line(c, 0.9);
    brazier(c, tx, ty, t, x * 3 + y + s);
    c.beginPath(); c.arc(tx, ty, r, 0, TAU); line(c, 1.3);
  }
  if (hpFrac < 0.5) { c.save(); c.translate(x, y); cracks(c, Math.round(x * 5 + y), 14, 3); c.restore(); }
}
// руины сегмента стены: щебень и дым
export function drawWallRubble(c, ax, ay, bx, by, t, lv, seed) {
  const r = seeded(seed), L = Math.hypot(bx - ax, by - ay), hw = WALL_W[lv] / 2;
  for (let i = 0; i < 9; i++) {
    const u = (i + r() * 0.8) / 9, x = ax + (bx - ax) * u + (r() - 0.5) * hw * 1.4, y = ay + (by - ay) * u + (r() - 0.5) * hw * 1.4, s = 1.6 + r() * 2.6;
    c.beginPath(); for (let k = 0; k < 5; k++) { const q = (k / 5) * TAU + r() * 0.7, p = s * (0.7 + r() * 0.5); c[k ? 'lineTo' : 'moveTo'](x + Math.cos(q) * p, y + Math.sin(q) * p); } c.closePath();
    c.fillStyle = i % 2 ? '#6f6a62' : '#55524b'; c.fill(); line(c, 0.7);
  }
  c.save(); c.translate((ax + bx) / 2, (ay + by) / 2); smoke(c, t, seed, 3, 0.6); c.restore();
}
