import { maxHpFor } from './economy.js?v=410';
// Спрайты зданий для общей карты в 2.5D: фундамент-двор, падающая тень 45°, фасад, боковая грань, объёмная крыша.
// Каждое здание рисуется один раз в кэш (worldview.js), каждый кадр рисуются только анимации (лопасти, огонь, дым, флаги).
// Система координат спрайта: ±100 единиц, (0,0) = центр двора; свет сверху-слева, тень вправо-вниз.

const OUT = '#1E1B18', LW = 1.3, TAU = Math.PI * 2;
const SHIFT = -16;     // двор центрируется в точке стройки

// ---------- помощники ----------
function rng(seed) {
  let a = seed >>> 0;
  return () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
const dk = (h, k) => { const n = parseInt(h.slice(1), 16), f = v => Math.max(0, Math.min(255, Math.round(v * k))); return `rgb(${f(n >> 16)},${f((n >> 8) & 255)},${f(n & 255)})`; };
const lerp = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
function poly(c, p, fill, lw = LW) {
  c.beginPath(); p.forEach(([x, y], i) => (i ? c.lineTo(x, y) : c.moveTo(x, y))); c.closePath();
  if (fill) { c.fillStyle = fill; c.fill(); }
  if (lw) { c.lineWidth = lw; c.strokeStyle = OUT; c.lineJoin = 'round'; c.stroke(); }
}
function ell(c, x, y, rx, ry, fill, lw = 0) {
  c.beginPath(); c.ellipse(x, y, rx, ry, 0, 0, TAU);
  if (fill) { c.fillStyle = fill; c.fill(); }
  if (lw) { c.lineWidth = lw; c.strokeStyle = OUT; c.stroke(); }
}
const circ = (c, x, y, r, fill, lw = LW) => ell(c, x, y, r, r, fill, lw);
function seg(c, p, col, lw) {
  c.beginPath(); p.forEach(([x, y], i) => (i ? c.lineTo(x, y) : c.moveTo(x, y)));
  c.strokeStyle = col; c.lineWidth = lw; c.lineCap = 'round'; c.lineJoin = 'round'; c.stroke();
}

// Двор и площадь под зданиями убраны: постройки стоят прямо на траве карты, только мягкая тень вправо-вниз
const yard = () => {}, paved = () => {};

function shadow(c, list) {
  const t = document.createElement('canvas'); t.width = c.canvas.width; t.height = c.canvas.height;
  const q = t.getContext('2d'); q.setTransform(c.getTransform()); q.fillStyle = '#000';
  const fill = p => { q.beginPath(); p.forEach(([x, y], i) => (i ? q.lineTo(x, y) : q.moveTo(x, y))); q.closePath(); q.fill(); };
  for (const [fp, vx, vy] of list) {
    const n = fp.length;
    fill(fp); fill(fp.map(([x, y]) => [x + vx, y + vy]));
    for (let i = 0; i < n; i++) { const a = fp[i], b = fp[(i + 1) % n]; fill([a, b, [b[0] + vx, b[1] + vy], [a[0] + vx, a[1] + vy]]); }
  }
  c.save(); c.setTransform(1, 0, 0, 1, 0, 0); c.globalAlpha = 0.38; c.drawImage(t, 0, 0); c.restore();
}
const fpBox = (x, gy, w, D, h) => { const dx = D * 0.6, dy = D * 0.4; return [[[x, gy], [x + w, gy], [x + w + dx, gy - dy], [x + dx, gy - dy]], h * 0.6, h * 0.55]; };

// текстура стены: брёвна, камень, кирпич
function texture(c, x, top, w, h, tex) {
  const col = 'rgba(0,0,0,.24)';
  if (tex === 'plank') { for (let y = top + 5; y < top + h - 1; y += 5) seg(c, [[x, y], [x + w, y]], col, 0.7); return; }
  const rh = tex === 'brick' ? 4 : 6, rw = tex === 'brick' ? 8 : 11;
  let r = 0;
  for (let y = top + rh; y < top + h; y += rh, r++) {
    seg(c, [[x, y], [x + w, y]], col, 0.6);
    for (let xx = x + (r % 2 ? rw / 2 : rw); xx < x + w; xx += rw) seg(c, [[xx, y - rh], [xx, y]], col, 0.5);
  }
}

// Слой 3: брусок с фасадом, затенённой боковой гранью и верхом
function block(c, x, gy, w, H, D, col, tex) {
  const dx = D * 0.6, dy = D * 0.4;
  poly(c, [[x + w, gy], [x + w + dx, gy - dy], [x + w + dx, gy - H - dy], [x + w, gy - H]], dk(col, 0.72));
  poly(c, [[x, gy - H], [x + w, gy - H], [x + w + dx, gy - H - dy], [x + dx, gy - H - dy]], dk(col, 1.12));
  poly(c, [[x, gy], [x + w, gy], [x + w, gy - H], [x, gy - H]], col);
  if (tex) texture(c, x, gy - H, w, H, tex);
}

// дом с двускатной крышей: фасад, боковая стена, фронтон, скат с черепицей и бликом
function house(c, x, gy, w, H, D, wall, roof, o = {}) {
  const dx = D * 0.6, dy = D * 0.4, Hr = o.Hr || 18, ov = 3;
  poly(c, [[x + w, gy], [x + w + dx, gy - dy], [x + w + dx, gy - H - dy], [x + w, gy - H]], dk(wall, 0.72));
  poly(c, [[x, gy], [x + w, gy], [x + w, gy - H], [x, gy - H]], wall);
  if (o.tex) texture(c, x, gy - H, w, H, o.tex);
  const n = 6;
  if (o.stripe) for (let i = 0; i < n; i++) poly(c, [[x + (w * i) / n, gy], [x + (w * (i + 1)) / n, gy], [x + (w * (i + 1)) / n, gy - H], [x + (w * i) / n, gy - H]], o.stripe[i % 2], 0);
  const ry = gy - H - dy / 2 - Hr, rl = [x + dx / 2 - ov, ry], rr = [x + w + dx / 2 + ov, ry];
  const el = [x - ov, gy - H + 3], er = [x + w + ov, gy - H + 3];
  poly(c, [[x + w, gy - H], [x + w + dx, gy - H - dy], [x + w + dx / 2, ry]], dk(o.stripe ? o.stripe[0] : wall, 0.8));
  if (o.stripe) {
    for (let i = 0; i < n; i++) poly(c, [lerp(el, er, i / n), lerp(el, er, (i + 1) / n), lerp(rl, rr, (i + 1) / n), lerp(rl, rr, i / n)], o.stripe[i % 2], 0);
    poly(c, [el, er, rr, rl], null);
  } else {
    poly(c, [el, er, rr, rl], roof);
    for (let k = 1; k < 4; k++) seg(c, [lerp(el, rl, k / 4), lerp(er, rr, k / 4)], 'rgba(0,0,0,.25)', 0.7);
  }
  poly(c, [lerp(el, rl, 0.82), lerp(er, rr, 0.82), rr, rl], 'rgba(255,255,255,.15)', 0);
  if (o.door) {
    const dw = 9, dh = Math.min(15, H - 4), dxp = x + w * (o.door === true ? 0.5 : o.door) - dw / 2;
    poly(c, [[dxp, gy], [dxp + dw, gy], [dxp + dw, gy - dh + 3], [dxp + dw / 2, gy - dh], [dxp, gy - dh + 3]], '#3a2210', 1);
  }
  if (o.win && w >= 40 && H >= 20) for (const f of [0.16, 0.84]) {
    const wx = x + w * f - 3.5; poly(c, [[wx, gy - H + 6], [wx + 7, gy - H + 6], [wx + 7, gy - H + 14], [wx, gy - H + 14]], '#2b3947', 1);
    seg(c, [[wx + 3.5, gy - H + 6], [wx + 3.5, gy - H + 14]], '#8aa0b4', 0.6);
  }
  return { rl, rr };
}

// башня с пирамидальной крышей
function tower(c, x, gy, w, H, D, wall, roof, Hp) {
  const dx = D * 0.6, dy = D * 0.4;
  block(c, x, gy, w, H, D, wall, 'stone');
  const apex = [x + w / 2 + dx / 2, gy - H - dy / 2 - Hp], ey = gy - H + 2;
  poly(c, [[x + w + 3, ey], [x + w + dx + 3, ey - dy], apex], dk(roof, 0.72));
  poly(c, [[x - 3, ey], [x + w + 3, ey], apex], roof);
  seg(c, [lerp([x - 3, ey], apex, 0.5), lerp([x + w + 3, ey], apex, 0.5)], 'rgba(0,0,0,.25)', 0.7);
  poly(c, [[x + w / 2 - 2, gy - H + 8], [x + w / 2 + 2, gy - H + 8], [x + w / 2 + 2, gy - H + 18], [x + w / 2 - 2, gy - H + 18]], '#1a1512', 0.8);
  return apex;
}

function fence(c, P) {
  for (let i = 0; i + 1 < P.length; i++) {
    const a = P[i], b = P[i + 1], n = Math.max(1, Math.round(Math.hypot(b[0] - a[0], b[1] - a[1]) / 9));
    for (const h of [4, 8]) seg(c, [[a[0], a[1] - h], [b[0], b[1] - h]], '#7a5530', 1.4);
    for (let k = 0; k <= n; k++) { const p = lerp(a, b, k / n); seg(c, [p, [p[0], p[1] - 10]], '#5c3f20', 2); }
  }
}
function logAt(c, x, y, len, r) {
  const g = c.createLinearGradient(0, y - r, 0, y + r);
  g.addColorStop(0, '#b9884f'); g.addColorStop(0.5, '#8a5a32'); g.addColorStop(1, '#5a3a1e');
  c.beginPath(); c.rect(x, y - r, len, r * 2); c.fillStyle = g; c.fill(); c.lineWidth = LW; c.strokeStyle = OUT; c.stroke();
  for (const k of [-0.4, 0.1, 0.5]) seg(c, [[x + 3, y + r * k], [x + len - 3, y + r * k]], 'rgba(50,30,14,.4)', 0.6);
  ell(c, x + len, y, r * 0.45, r, '#d8a866', LW);
  ell(c, x + len, y, r * 0.22, r * 0.55, null, 0.5);
}
const barrel = (c, x, y) => {
  poly(c, [[x - 8, y - 18], [x + 8, y - 18], [x + 8, y], [x - 8, y]], '#8b5a2e', 0);
  ell(c, x, y, 8, 3, '#7a4c26', LW);
  c.fillStyle = '#8b5a2e'; c.fillRect(x - 8, y - 18, 16, 18);
  seg(c, [[x - 8, y - 18], [x - 8, y]], OUT, LW); seg(c, [[x + 8, y - 18], [x + 8, y]], OUT, LW);
  for (const h of [4, 13]) seg(c, [[x - 8, y - h], [x + 8, y - h]], '#3a3a40', 1.2);
  ell(c, x, y - 18, 8, 3, '#3a8fc4', LW);
};

// ---------- ФЕРМА: пшеничное поле, плетень, ветряная мельница ----------
const farmHub = lv => { const s = 1 + (lv - 1) * 0.05; return [44, 16 - 47 * s, s]; };
function farm(c, lv) {
  const s = 1 + (lv - 1) * 0.05, mx = 44, by = 16, H = 52 * s, top = by - H;
  yard(c, 0, 22, 94, 62, 11);
  const field = (x, y, w, h, col, line, wheat) => {
    poly(c, [[x, y + h], [x + w, y + h], [x + w + 10, y], [x + 10, y]], col, 0);
    if (wheat) {
      for (let i = 0; i <= w; i += 7) seg(c, [[x + i, y + h], [x + i + 10, y]], line, 1.3);
      for (let i = 3; i < w; i += 7) for (let k = 1; k < 5; k++) { const p = lerp([x + i, y + h], [x + i + 10, y], k / 5); seg(c, [p, [p[0], p[1] - 4]], '#C8922E', 1.2); circ(c, p[0], p[1] - 4.5, 0.9, '#EBC964', 0); }
    } else for (let j = 3; j < h; j += 5) seg(c, [[x + (10 * j) / h, y + h - j], [x + w + (10 * j) / h, y + h - j]], line, 1.6);
    poly(c, [[x, y + h], [x + w, y + h], [x + w + 10, y], [x + 10, y]], null);
  };
  field(-88, -4, 74, 40, '#D4A843', '#9E7828', true);
  if (lv >= 3) field(-88, 40, 74, 26, '#7a5530', '#4e331c', false);
  const fb = lv >= 3 ? 68 : 38;
  fence(c, [[-92, -2], [-92, fb], [-12, fb]]);
  fence(c, [[-92, -6], [-4, -6]]);
  const sh = [[[[mx - 17 * s, by], [mx + 17 * s, by], [mx + 17 * s, by + 3], [mx - 17 * s, by + 3]], 52 * s, 28 * s]];
  if (lv >= 4) sh.push(fpBox(24, 84, 38, 14, 26));
  shadow(c, sh);
  ell(c, mx, by, 17 * s, 5 * s, '#6f695f', LW);
  poly(c, [[mx - 17 * s, by], [mx, by], [mx, top], [mx - 11 * s, top]], '#a8a296', 0);
  poly(c, [[mx, by], [mx + 17 * s, by], [mx + 11 * s, top], [mx, top]], '#837d72', 0);
  poly(c, [[mx - 17 * s, by], [mx + 17 * s, by], [mx + 11 * s, top], [mx - 11 * s, top]], null);
  for (let k = 1; k < 6; k++) { const y = by - (k * H) / 6, hw = 17 * s - 6 * s * (k / 6); seg(c, [[mx - hw, y], [mx + hw, y]], 'rgba(0,0,0,.22)', 0.6); }
  poly(c, [[mx - 4 * s, by], [mx + 4 * s, by], [mx + 4 * s, by - 9 * s], [mx, by - 13 * s], [mx - 4 * s, by - 9 * s]], '#3a2210', 1);
  poly(c, [[mx - 3, by - 30 * s], [mx + 3, by - 30 * s], [mx + 3, by - 24 * s], [mx - 3, by - 24 * s]], '#2b3947', 0.8);
  poly(c, [[mx - 14 * s, top], [mx, top - 26 * s], [mx, top]], '#9c5b36', 0);
  poly(c, [[mx, top], [mx, top - 26 * s], [mx + 14 * s, top]], '#7a4526', 0);
  poly(c, [[mx - 14 * s, top], [mx + 14 * s, top], [mx, top - 26 * s]], null);
  const [hx, hy] = farmHub(lv); circ(c, hx, hy, 3.5, '#5a3a1e', 1);
  if (lv >= 4) house(c, 24, 84, 38, 14, 14, '#a8392c', '#6b2a20', { Hr: 12, door: true, tex: 'plank' });
  if (lv >= 5) for (const [x, y] of [[72, 62], [82, 72]]) { circ(c, x, y, 6, '#d9b857'); circ(c, x, y, 3.2, null, 0.7); }
}
function farmAnim(c, lv, t) {
  const [hx, hy, s] = farmHub(lv);
  const L = 42 * s, x0 = 7 * s, y0 = -1, y1 = -12 * s, N = 5;
  c.save(); c.translate(hx, hy); c.rotate(t * 0.9);
  for (let k = 0; k < 4; k++) {
    c.save(); c.rotate((k * Math.PI) / 2);
    seg(c, [[0, 0], [L, 0]], '#3a2412', 2.6);                                   // вал крыла
    for (let j = 0; j < N; j += 2) {                                            // паруса: через одну ячейку
      const xa = x0 + ((L - x0) * j) / N, xb = x0 + ((L - x0) * (j + 1)) / N;
      poly(c, [[xa, y0], [xb, y0], [xb, y1], [xa, y1]], '#d8ccaa', 0);
      for (let q = 1; q < 3; q++) seg(c, [[xa, y0 + ((y1 - y0) * q) / 3], [xb, y0 + ((y1 - y0) * q) / 3]], 'rgba(90,70,40,.45)', 0.6);
    }
    poly(c, [[x0, y0], [L, y0], [L, y1], [x0, y1]], null, 1.3);                 // рама
    for (let j = 1; j < N; j++) { const x = x0 + ((L - x0) * j) / N; seg(c, [[x, y0], [x, y1]], '#4a2e16', 1.2); }
    seg(c, [[x0, (y0 + y1) / 2], [L, (y0 + y1) / 2]], '#4a2e16', 1);
    seg(c, [[x0, y0], [L, y1]], '#4a2e16', 1);                                  // раскос
    c.restore();
  }
  c.restore();
  circ(c, hx, hy, 3.5, '#6b4a24', 1);
}

// ---------- ЛЕСОПИЛКА: навес, пила, штабель брёвен ----------
const SAW_DISC = [5, 24];
function sawmill(c, lv) {
  yard(c, 0, 22, 94, 62, 23);
  const rows = 2 + (lv >= 3) + (lv >= 5);
  shadow(c, [fpBox(-84, 30, 54, 22, 34), fpBox(-26, 36, 60, 22, 30), fpBox(-90, 80, 46, 8, rows * 9)]);
  house(c, -84, 30, 54, 22, 22, '#8a5a32', '#6B4A2A', { tex: 'plank', door: true, Hr: 16 });
  // открытый навес на столбах
  const x = -26, gy = 36, w = 60, H = 26, D = 22, dx = D * 0.6, dy = D * 0.4;
  for (const px of [x + dx, x + w + dx]) seg(c, [[px, gy - dy], [px, gy - dy - H]], '#4b3418', 3);
  block(c, -12, 34, 34, 7, 12, '#cfa468', 'plank');
  poly(c, [[x + w + 2, gy - H], [x + w + dx + 2, gy - H - dy], [x + w + dx + 2, gy - H - dy + 4], [x + w + 2, gy - H + 4]], '#5a3a1e');
  poly(c, [[x - 2, gy - H], [x + w + 2, gy - H], [x + w + dx + 2, gy - H - dy], [x + dx - 2, gy - H - dy]], '#9a6a38');
  for (let i = 1; i < 6; i++) seg(c, [[x + (w * i) / 6, gy - H], [x + (w * i) / 6 + dx, gy - H - dy]], 'rgba(40,20,5,.35)', 0.7);
  poly(c, [[x - 2, gy - H], [x + w + 2, gy - H], [x + w + 2, gy - H + 4], [x - 2, gy - H + 4]], '#6B4A2A');
  for (const px of [x + 3, x + w - 3]) seg(c, [[px, gy], [px, gy - H + 4]], '#4b3418', 3);
  for (let i = 0; i < rows; i++) logAt(c, -90 + (i % 2) * 4, 80 - i * 9, 42, 4.6);
  logAt(c, -44, 86, 26, 4.2);
  if (lv >= 3) block(c, -26, 86, 34, 10, 10, '#d9b57a', 'plank');
  if (lv >= 5) block(c, 14, 86, 30, 12, 10, '#cfa468', 'plank');
}
function sawAnim(c, lv, t) {
  const [x, y] = SAW_DISC;
  c.save(); c.translate(x, y); c.rotate(-t * 6);
  circ(c, 0, 0, 7.5, '#c3cad0', 1);
  for (let k = 0; k < 12; k++) { const a = (k / 12) * TAU; seg(c, [[Math.cos(a) * 7.5, Math.sin(a) * 7.5], [Math.cos(a) * 10, Math.sin(a) * 10]], OUT, 1.4); }
  circ(c, 0, 0, 1.8, '#5a3a1e', 0.6);
  c.restore();
  for (let i = 0; i < 5; i++) { const u = (t * 1.6 + i / 5) % 1; circ(c, x + 9 + u * 12, y + 4 - u * 8 + i, 1.1 * (1 - u) + 0.3, `rgba(235,205,150,${0.8 - u * 0.7})`, 0); }
}

// ---------- КУЗНИЦА / ПЕЧЬ: купольная печь, труба, наковальня, бочка ----------
function forge(c, lv) {
  yard(c, 0, 22, 86, 60, 31);
  shadow(c, [fpBox(-34, 36, 58, 26, 38), fpBox(8, 20, 14, 10, 48)]);
  block(c, 8, 20, 14, 46, 10, '#8a4a38', 'brick');
  block(c, 6, -26, 18, 5, 12, '#5a5a5e');
  block(c, -34, 36, 58, 26, 26, '#4E545C', 'stone');
  const cx = 2.8, cy = 6, g = c.createLinearGradient(cx - 24, cy - 19, cx + 24, cy);
  g.addColorStop(0, '#7f858d'); g.addColorStop(1, '#3b4047');
  c.beginPath(); c.ellipse(cx, cy, 24, 19, 0, Math.PI, TAU); c.closePath(); c.fillStyle = g; c.fill(); c.lineWidth = LW; c.strokeStyle = OUT; c.stroke();
  for (const f of [0.5, 0.78]) { c.beginPath(); c.ellipse(cx, cy, 24 * f, 19 * f, 0, Math.PI, TAU); c.strokeStyle = 'rgba(0,0,0,.25)'; c.lineWidth = 0.7; c.stroke(); }
  c.beginPath(); c.ellipse(cx, cy, 20, 15, 0, Math.PI * 1.05, Math.PI * 1.45); c.strokeStyle = 'rgba(255,255,255,.3)'; c.lineWidth = 1.6; c.stroke();
  c.beginPath(); c.moveTo(-14, 36); c.lineTo(-14, 24); c.arc(-5, 24, 9, Math.PI, 0); c.lineTo(4, 36); c.closePath(); c.fillStyle = '#1a0f0a'; c.fill(); c.lineWidth = LW; c.strokeStyle = OUT; c.stroke();
  ell(c, -5, 31, 8, 5, '#FF4500'); ell(c, -5, 33, 4.5, 3, '#FFD700');
  // наковальня
  poly(c, [[-70, 58], [-52, 58], [-46, 62], [-54, 64], [-56, 70], [-66, 70], [-64, 64], [-72, 63]], '#5a5e66');
  seg(c, [[-68, 60], [-54, 60]], 'rgba(255,255,255,.4)', 1.2);
  barrel(c, 54, 66);
  for (const [x, y, r] of [[-26, 70, 5], [-18, 72, 4.5], [-22, 66, 4], [-12, 69, 3.6], [-30, 74, 3.4]]) { circ(c, x, y, r, '#2d3036', 0.9); circ(c, x - r * 0.3, y - r * 0.2, 0.9, '#d98a3a', 0); }
  if (lv >= 2) for (let i = 0; i < 3; i++) block(c, 18 + i * 8, 80 - (i % 2) * 2, 8, 4, 6, '#c8cad0');
  if (lv >= 4) for (const [x, y, r] of [[34, 76, 4], [40, 78, 3.4], [37, 72, 3]]) circ(c, x, y, r, '#17181b', 0.8);
}
function forgeAnim(c, lv, t) {
  const fl = 0.85 + Math.sin(t * 17) * 0.1 + Math.sin(t * 7.3) * 0.08;
  const g = c.createRadialGradient(-5, 31, 1, -5, 31, 15 * fl);
  g.addColorStop(0, 'rgba(255,240,170,.95)'); g.addColorStop(0.4, 'rgba(255,120,30,.75)'); g.addColorStop(1, 'rgba(255,70,10,0)');
  c.fillStyle = g; c.beginPath(); c.arc(-5, 31, 15 * fl, 0, TAU); c.fill();
  ell(c, -5, 32, 6 * fl, 4 * fl, '#FFB52E'); ell(c, -5, 33, 3 * fl, 2 * fl, '#FFF0A0');
  for (let i = 0; i < 6; i++) {
    const u = (t * 0.3 + i / 6) % 1;
    const smx = 15 + Math.sin(u * 5 + i) * 4 + u * 14, smy = -28 - u * 44, ss = u < 0.5 ? 2 : 4;   // дым пиксельными квадратами, по сетке 2
    c.fillStyle = `rgba(${90 + u * 80},${90 + u * 80},${95 + u * 80},${(1 - u) * 0.6})`; c.fillRect(Math.round(smx / 2) * 2 - ss / 2, Math.round(smy / 2) * 2 - ss / 2, ss, ss);
  }
  const sp = (t * 3) % 1;
  if (sp < 0.4) for (let i = 0; i < 4; i++) { c.fillStyle = '#ffd56a'; c.fillRect(Math.round((-60 + Math.cos(i * 1.7) * sp * 20) / 2) * 2, Math.round((56 - sp * 12 + Math.sin(i * 2.3) * sp * 10) / 2) * 2, 2, 2); }   // искры 2×2 px
}

// ---------- РЫНОК: мощёная площадь, три полосатых шатра, прилавки, тележка ----------
const TENTS = [[-78, '#C0392B'], [-32, '#2F78C2'], [14, '#D9A72A']];
const TENT = { gy: 4, w: 38, H: 10, D: 22, Hr: 16 };
function market(c, lv) {
  yard(c, 0, 22, 98, 66, 41);
  paved(c, 0, 22, 88, 57, 42);
  const stalls = Math.min(3, lv), sx = [-80, -42, -4];
  const sh = TENTS.map(([x]) => fpBox(x, TENT.gy, TENT.w, TENT.D, 26));
  for (let i = 0; i < stalls; i++) sh.push(fpBox(sx[i], 50, 30, 12, 10));
  sh.push(fpBox(36, 66, 32, 14, 12));
  shadow(c, sh);
  for (const [x, col] of TENTS) { const r = house(c, x, TENT.gy, TENT.w, TENT.H, TENT.D, '#f4efe0', null, { Hr: TENT.Hr, stripe: [col, '#f4efe0'] }); seg(c, [[r.rr[0], r.rr[1]], [r.rr[0], r.rr[1] - 12]], '#3a2a14', 1.6); }
  for (let i = 0; i < stalls; i++) {
    block(c, sx[i], 50, 30, 10, 12, '#8b5a2e', 'plank');
    for (let k = 0; k < 4; k++) circ(c, sx[i] + 6 + k * 7 + 4, 50 - 10 - 5, 2.6, ['#d6402f', '#f0b429', '#7bc043', '#e8742a'][(k + i) % 4], 0.8);
  }
  block(c, 36, 66, 32, 12, 14, '#8b5a2e', 'plank');
  for (let k = 0; k < 5; k++) circ(c, 41 + k * 6, 66 - 15, 3, ['#d6402f', '#f0b429', '#7bc043'][k % 3], 0.8);
  for (const x of [44, 62]) ell(c, x, 70, 3.4, 6.5, '#4b3418', 1);
  seg(c, [[68, 62], [80, 74]], '#6b4a24', 2);
  for (const [x, y] of [[-14, 70], [-4, 76], [6, 70]]) { ell(c, x, y, 6, 4.4, '#d8c9a0', 1); seg(c, [[x - 2, y - 4], [x + 2, y - 4]], '#8a7a50', 1); }
  if (lv >= 4) for (const [x, y] of [[-88, 56], [-82, 64]]) { circ(c, x, y, 5, '#8b5a2e', 1); circ(c, x, y, 3, '#a8733c', 0.6); }
}
function marketAnim(c, lv, t) {
  TENTS.forEach(([x, col], i) => {
    const px = x + TENT.w + TENT.D * 0.3 + 3, py = TENT.gy - TENT.H - TENT.D * 0.2 - TENT.Hr - 12, w = Math.sin(t * 4 + i * 1.7) * 2.5;
    c.beginPath(); c.moveTo(px, py); c.quadraticCurveTo(px + 5, py - 2 + w, px + 11 + w, py + 1); c.quadraticCurveTo(px + 5, py + 3 + w * 0.5, px, py + 6); c.closePath();
    c.fillStyle = col; c.fill(); c.lineWidth = 0.9; c.strokeStyle = OUT; c.stroke();
  });
}

// ---------- КАЗАРМА: каменный зал с красной черепицей, башня с флагом, тренировочный плац ----------
const BAR_APEX = [26 + 12 + 5.4, 22 - 46 - 3.6 - 22];
function barracks(c, lv) {
  yard(c, 0, 26, 96, 64, 53);
  shadow(c, [fpBox(-90, 24, 114, 20, 40), fpBox(26, 22, 24, 18, 62)]);
  house(c, -90, 24, 114, 26, 20, '#9a9a94', '#A83232', { tex: 'stone', Hr: 18, door: 0.5, win: true });
  for (const x of [-78, -62, -6, 10]) seg(c, [[x, 24], [x, 2]], '#4a3426', 1.6);
  seg(c, [[-90, 12], [24, 12]], '#4a3426', 1.2);
  const apex = tower(c, 26, 22, 24, 46, 18, '#9a9a94', '#A83232', 22);
  seg(c, [apex, [apex[0], apex[1] - 16]], '#3a2a14', 2);
  // плац: мишени-чучела и стойка с копьями
  const n = 2 + (lv >= 3) + (lv >= 5);
  for (let i = 0; i < n; i++) {
    const x = -76 + i * 30, y = 64;
    ell(c, x + 3, y + 1, 7, 2.4, 'rgba(0,0,0,.3)');
    seg(c, [[x, y], [x, y - 20]], '#5c3f20', 2.4); seg(c, [[x - 8, y - 14], [x + 8, y - 14]], '#5c3f20', 2);
    circ(c, x, y - 20, 6.5, '#e8d9a0', 1); circ(c, x, y - 20, 4.2, '#d94a3d', 0.6); circ(c, x, y - 20, 1.6, '#fff', 0);
  }
  block(c, 40, 74, 34, 8, 8, '#6b4a24', 'plank');
  for (let i = 0; i < 4; i++) { seg(c, [[44 + i * 7, 66], [47 + i * 7, 50]], '#9aa0a8', 1.6); seg(c, [[47 + i * 7, 50], [47 + i * 7, 47]], '#d8dce0', 1.6); }
  if (lv >= 4) { block(c, -100 + 12, 84, 26, 8, 8, '#8b5a2e', 'plank'); circ(c, -62, 88, 3, '#2d3036', 0.7); }
}
function barracksAnim(c, lv, t, col) {
  const [px, py] = [BAR_APEX[0], BAR_APEX[1] - 16], w = Math.sin(t * 4) * 3;
  c.beginPath(); c.moveTo(px, py); c.quadraticCurveTo(px + 9, py - 2 + w, px + 19 + w, py + 1); c.lineTo(px + 19 + w, py + 10); c.quadraticCurveTo(px + 9, py + 7 + w * 0.6, px, py + 11); c.closePath();
  c.fillStyle = col; c.fill(); c.lineWidth = 1; c.strokeStyle = OUT; c.stroke();
}


// ---------- КРЕПОСТЬ: каменный бастион, 4 угловые башенки с зубцами, ворота, флаг страны ----------
const ST = '#8d8a82', FD = 9, FDX = FD * 0.6, FDY = FD * 0.4;
const FORT_POLE = [18, -8];
function merlons(c, x0, x1, y, col, n) {
  const w = (x1 - x0) / (n * 2 - 1);
  for (let i = 0; i < n; i++) { const x = x0 + i * 2 * w; poly(c, [[x, y], [x + w, y], [x + w, y - 6], [x, y - 6]], col, 0.9); }
}
function fortTower(c, cx, gy) {
  block(c, cx - 12, gy, 24, 46, 14, ST, 'stone');
  merlons(c, cx - 14, cx + 14, gy - 46, '#a6a39a', 4);
  poly(c, [[cx - 2, gy - 30], [cx + 2, gy - 30], [cx + 2, gy - 22], [cx - 2, gy - 22]], '#1a1512', 0.8);
}
function fort(c, lv) {
  yard(c, 0, 22, 96, 64, 67);
  const dx = 36 * 0.6, dy = 36 * 0.4, gy = 48;
  const tw = [[-50, gy], [50, gy], [-50 + dx, gy - dy], [50 + dx, gy - dy]];
  shadow(c, [fpBox(-50, gy, 100, 36, 28), ...tw.map(([x, y]) => fpBox(x - 12, y, 24, 14, 46))]);
  fortTower(c, tw[2][0], tw[2][1]); fortTower(c, tw[3][0], tw[3][1]);
  block(c, -50, gy, 100, 28, 36, ST, 'stone');
  merlons(c, -40, 40, gy - 28, '#a6a39a', 7 + (lv >= 3 ? 1 : 0));
  // ворота с аркой и решёткой
  c.beginPath(); c.moveTo(-9, gy); c.lineTo(-9, gy - 14); c.arc(0, gy - 14, 9, Math.PI, 0); c.lineTo(9, gy); c.closePath();
  c.fillStyle = '#2a1a0e'; c.fill(); c.lineWidth = LW; c.strokeStyle = OUT; c.stroke();
  for (const x of [-4.5, 0, 4.5]) seg(c, [[x, gy], [x, gy - 21]], '#5a5e66', 1.2);
  seg(c, [[-9, gy - 8], [9, gy - 8]], '#5a5e66', 1.2);
  fortTower(c, tw[0][0], tw[0][1]); fortTower(c, tw[1][0], tw[1][1]);
  seg(c, [[FORT_POLE[0] + 4, gy - 28], [FORT_POLE[0] + 4, FORT_POLE[1] - 24]], '#3a2a14', 2);
}
function fortAnim(c, lv, t, col) {
  if (!col) return;
  const px = FORT_POLE[0] + 4, py = FORT_POLE[1] - 24, w = Math.sin(t * 4) * 3;
  c.beginPath(); c.moveTo(px, py); c.quadraticCurveTo(px + 9, py - 2 + w, px + 19 + w, py + 1); c.lineTo(px + 19 + w, py + 10); c.quadraticCurveTo(px + 9, py + 7 + w * 0.6, px, py + 11); c.closePath();
  c.fillStyle = col; c.fill(); c.lineWidth = 1; c.strokeStyle = OUT; c.stroke();
}

// ---------- визуал уровней ----------
// Ур. 2–3: боковая деревянная пристройка и табличка в золотой рамке; Ур. 4–5: каменная башенка с черепичной крышей и флажок страны.
const ANNEX = { x: 58, gy: 90, w: 32 };
const TOWER = { x: -98, gy: 92, w: 18, H: 34, Hp: 14 };
function levelExtras(c, lv) {
  if (lv >= 2) {
    shadow(c, [fpBox(ANNEX.x, ANNEX.gy, ANNEX.w, 12, 13)]);
    house(c, ANNEX.x, ANNEX.gy, ANNEX.w, 13, 12, '#8b5a2e', '#6b4a2a', { Hr: 9, tex: 'plank', door: true });
    // табличка с золотой рамкой у входа во двор
    poly(c, [[-14, 96], [14, 96], [14, 108], [-14, 108]], '#2b2118', 0);
    c.lineWidth = 2.2; c.strokeStyle = '#e8c970'; c.strokeRect(-14, 96, 28, 12);
    c.lineWidth = 0.8; c.strokeStyle = '#8a6a1c'; c.strokeRect(-12.2, 97.8, 24.4, 8.4);
    for (let i = 0; i < Math.min(lv, 5); i++) circ(c, -8 + i * 4, 102, 0.9, '#ffe9a0', 0);
  }
  if (lv >= 4) {
    shadow(c, [fpBox(TOWER.x, TOWER.gy, TOWER.w, 12, TOWER.H)]);
    tower(c, TOWER.x, TOWER.gy, TOWER.w, TOWER.H, 12, '#9a9a94', '#B5532F', TOWER.Hp);
  }
}
// острие башни (для флажка страны)
const TOWER_APEX = [TOWER.x + TOWER.w / 2 + 12 * 0.3, TOWER.gy - TOWER.H - 12 * 0.2 - TOWER.Hp];
function levelFlag(c, lv, t, col) {
  if (lv < 4 || !col) return;
  const [px, py] = TOWER_APEX, w = Math.sin(t * 4 + 1) * 2.5;
  seg(c, [[px, py], [px, py - 16]], '#3a2a14', 1.6);
  c.beginPath(); c.moveTo(px, py - 16); c.quadraticCurveTo(px + 7, py - 17 + w, px + 14 + w, py - 14); c.lineTo(px + 14 + w, py - 7); c.quadraticCurveTo(px + 7, py - 10 + w * 0.6, px, py - 8); c.closePath();
  c.fillStyle = col; c.fill(); c.lineWidth = 0.9; c.strokeStyle = OUT; c.stroke();
}

// ---------- реестр ----------
const wrap = (draw, anim) => ({
  R: 100,
  draw: (c, lv) => { c.translate(0, SHIFT); draw(c, Math.max(1, lv)); levelExtras(c, Math.max(1, lv)); },
  anim: (c, lv, t, col) => { c.translate(0, SHIFT); anim(c, Math.max(1, lv), t, col); levelFlag(c, Math.max(1, lv), t, col); },
});
export const KINDS = {
  farm: wrap(farm, farmAnim),
  sawmill: wrap(sawmill, sawAnim),
  forge: wrap(forge, forgeAnim),
  market: wrap(market, marketAnim),
  barracks: wrap(barracks, barracksAnim),
  fort: { R: 100, draw: () => {}, anim: () => {} },   // форт рисует render.js строго сверху (fortgfx.js)
};

// Кузница для столицы: тот же рисунок, что у кузницы на карте (печь, горн, наковальня, бочка), без двора; дым и огонь запечены
export function drawForgeSprite(c, lv = 3, t = 0.6) {
  c.save(); c.translate(0, SHIFT); forge(c, lv); forgeAnim(c, lv, t); c.restore();
}

// ---------- состояние построек: полоска HP, щепки и дым при ударе, руины, пыль стройки после починки ----------
// Форты и их руины рисует render.js (drawWalls). Здесь — обычные постройки; экранные размеры, мировые координаты.
const TAU2 = Math.PI * 2;
const hh = n => { const s = Math.sin(n * 127.1 + 311.7) * 43758.5453; return s - Math.floor(s); };
function bar(ctx, x, y, w, f) {
  f = Math.max(0, Math.min(1, f));
  ctx.fillStyle = 'rgba(8,10,6,0.78)'; ctx.fillRect(x - w / 2, y, w, 6);
  ctx.fillStyle = f > 0.5 ? '#5fd35f' : f > 0.25 ? '#f0c443' : '#e5484d';
  ctx.fillRect(x - w / 2 + 1, y + 1, Math.max(0, (w - 2) * f), 4);
  ctx.strokeStyle = 'rgba(235,225,190,0.75)'; ctx.lineWidth = 1; ctx.strokeRect(x - w / 2 + 0.5, y + 0.5, w - 1, 5);
}
function ruinAt(ctx, x, y, sc, t, seed) {
  const R = 24 * sc;
  ctx.fillStyle = 'rgba(0,0,0,0.28)'; ctx.beginPath(); ctx.ellipse(x + 3 * sc, y + 4 * sc, R, R * 0.55, 0, 0, TAU2); ctx.fill();
  ctx.fillStyle = '#2b241d'; ctx.beginPath(); ctx.ellipse(x, y, R * 0.9, R * 0.55, 0, 0, TAU2); ctx.fill();
  for (let i = 0; i < 7; i++) {
    const a = hh(seed + i) * TAU2, d = R * (0.15 + hh(seed * 3 + i) * 0.6), s = (2 + hh(seed + i * 5) * 3) * sc;
    ctx.fillStyle = i % 2 ? '#6f6a62' : '#4a4640';
    ctx.fillRect(x + Math.cos(a) * d - s / 2, y + Math.sin(a) * d * 0.55 - s / 2, s, s * 0.7);
  }
  for (let k = 0; k < 3; k++) {
    const u = (t * 0.2 + k / 3 + hh(seed + k)) % 1;
    ctx.fillStyle = 'rgba(80,78,74,' + ((1 - u) * 0.5).toFixed(3) + ')';
    ctx.beginPath(); ctx.arc(x + Math.sin(u * 4 + k) * 3 * sc + u * 5 * sc, y - u * 24 * sc - 4 * sc, (2 + u * 5) * sc, 0, TAU2); ctx.fill();
  }
}
function chipsAt(ctx, x, y, sc, t, seed, k) {
  for (let i = 0; i < 6; i++) {
    const p = (t * 2.2 + i / 6 + hh(seed + i)) % 1, a = hh(seed * 7 + i) * TAU2;
    const px = x + Math.cos(a) * 14 * sc * (0.5 + p), py = y - 8 * sc - p * 18 * sc;
    ctx.fillStyle = 'rgba(138,90,50,' + (k * (1 - p)).toFixed(3) + ')';
    ctx.fillRect(px, py, 2.2 * sc, 1.2 * sc);
  }
}
function dustAt(ctx, x, y, sc, age, seed) {
  const p = Math.min(1, age / 1.2);
  ctx.fillStyle = 'rgba(232,220,190,' + ((1 - p) * 0.55).toFixed(3) + ')';
  for (let i = 0; i < 5; i++) {
    const a = hh(seed + i) * TAU2, d = (10 + p * 22) * sc;
    ctx.beginPath(); ctx.arc(x + Math.cos(a) * d, y + Math.sin(a) * d * 0.5, (2 + p * 3) * sc, 0, TAU2); ctx.fill();
  }
}
// маркер уровня (I, II, III) над зданием; при улучшении маркер синий
const ROMAN = ['', 'I', 'II', 'III', 'IV', 'V'];
function levelMark(ctx, x, y, sc, lv, upg) {
  const text = ROMAN[lv] || String(lv), k = Math.max(0.8, sc);
  const w = (text.length * 7 + 8) * k, h = 13 * k;
  ctx.beginPath(); ctx.roundRect(x - w / 2, y - h / 2, w, h, 4 * k);
  ctx.fillStyle = upg ? 'rgba(28,44,72,0.94)' : 'rgba(30,27,24,0.92)'; ctx.fill();
  ctx.lineWidth = 1.2; ctx.strokeStyle = upg ? '#8fc4ff' : '#e6c46a'; ctx.stroke();
  ctx.fillStyle = '#fff3c4'; ctx.font = `800 ${Math.round(10 * k)}px system-ui, sans-serif`;
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(text, x, y + 0.5 * k);
}
// полоска прогресса улучшения под зданием (синяя)
function upgradeBar(ctx, x, y, sc, f) {
  const w = 40 * sc, h = 6 * sc;
  ctx.fillStyle = 'rgba(8,10,6,0.78)'; ctx.fillRect(x - w / 2, y, w, h);
  ctx.fillStyle = '#4aa8ff'; ctx.fillRect(x - w / 2 + 1, y + 1, Math.max(0, (w - 2) * Math.max(0, Math.min(1, f))), Math.max(1, h - 2));
  ctx.strokeStyle = 'rgba(200,225,255,0.75)'; ctx.lineWidth = 1; ctx.strokeRect(x - w / 2 + 0.5, y + 0.5, w - 1, h - 1);
}
export function drawBuildingState(ctx, cam, dpr, econs, t) {
  const sc = Math.max(0.6, cam.scale);
  ctx.save();
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  for (const e of econs) {
    if (e.out) continue;
    for (const b of e.buildings) {
      if (b.kind === 'fort') continue;
      const x = (b.x - cam.x) * cam.scale + cam.viewW / 2, y = (b.y - cam.y) * cam.scale + cam.viewH / 2;
      if (x < -90 || y < -90 || x > cam.viewW + 90 || y > cam.viewH + 90) continue;
      const seed = (b.id || 0) * 37 + e.id * 1009;
      if (b.ruined) ruinAt(ctx, x, y, sc, t, seed);
      else if (b.hitT > 0) chipsAt(ctx, x, y, sc, t, seed, Math.min(1, b.hitT / 0.4));
      if (b.fixT != null && t - b.fixT < 1.2) dustAt(ctx, x, y, sc, t - b.fixT, seed);
      const mh = maxHpFor(e, b), hp = b.ruined ? 0 : (b.hp ?? mh);
      if (hp < mh) bar(ctx, x, y - 30 * sc - 12, 40, hp / mh);
      if (!b.ruined) levelMark(ctx, x + 36 * sc, y - 36 * sc, sc, b.lv, !!b.upg);
      if (b.upg) upgradeBar(ctx, x, y + 14 * sc, sc, 1 - b.upg.left / b.upg.total);
      if (b.build) upgradeBar(ctx, x, y + 14 * sc, sc, 1 - b.build.left / b.build.total);
      if (b.fix) upgradeBar(ctx, x, y + 14 * sc, sc, 1 - b.fix.left / b.fix.total);   // починка   // стройплощадка
    }
  }
  ctx.restore();
}
