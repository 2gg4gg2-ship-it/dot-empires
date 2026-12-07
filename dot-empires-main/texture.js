// Процедурные текстуры «сурового средневековья»: камень, старое дерево, старение, грязь. Всё рисуется один раз при создании
// спрайтов (OffscreenCanvas / canvas), в кадре ничего не считается. Детерминировано: один seed даёт одну картинку.

export function seeded(seed = 1) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
export function shade(hex, k) {                    // k > 0 светлее, k < 0 темнее
  const n = parseInt(hex.slice(1), 16), f = v => Math.max(0, Math.min(255, Math.round(k > 0 ? v + (255 - v) * k : v * (1 + k))));
  return `rgb(${f(n >> 16)},${f((n >> 8) & 255)},${f(n & 255)})`;
}
const SEAM = '#1A1C1E';

// Неровная каменная кладка: блоки разного размера, тёмные швы, сколы на углах, трещины, зернистость.
export function drawStoneMasonry(ctx, x, y, w, h, baseColor = '#4B4E52', seed = 1) {
  const r = seeded(seed + (x * 7 + y * 13 | 0));
  ctx.save();
  ctx.beginPath(); ctx.rect(x, y, w, h); ctx.clip();
  ctx.fillStyle = SEAM; ctx.fillRect(x, y, w, h);
  let yy = y - r() * 3;
  while (yy < y + h) {
    const bh = 5.5 + r() * 4.5;
    let xx = x - r() * 9;
    while (xx < x + w) {
      const bw = 9 + r() * 13, v = (r() - 0.5) * 0.34;
      const x0 = xx + 0.6, y0 = yy + 0.6, x1 = xx + bw - 0.6, y1 = yy + bh - 0.6, c = 1 + r() * 1.6;
      ctx.beginPath();                                   // блок со сколотыми углами
      ctx.moveTo(x0 + (r() < 0.4 ? c : 0), y0); ctx.lineTo(x1 - (r() < 0.4 ? c : 0), y0);
      ctx.lineTo(x1, y0 + (r() < 0.4 ? c : 0)); ctx.lineTo(x1, y1 - (r() < 0.4 ? c : 0));
      ctx.lineTo(x1 - (r() < 0.4 ? c : 0), y1); ctx.lineTo(x0 + (r() < 0.4 ? c : 0), y1);
      ctx.lineTo(x0, y1 - (r() < 0.4 ? c : 0)); ctx.lineTo(x0, y0 + (r() < 0.4 ? c : 0)); ctx.closePath();
      ctx.fillStyle = shade(baseColor, v); ctx.fill();
      ctx.fillStyle = 'rgba(104,108,112,.30)'; ctx.fillRect(x0 + 0.5, y0, Math.max(0, x1 - x0 - 1), 0.9);   // блик на верхнем ребре
      ctx.fillStyle = 'rgba(0,0,0,.28)'; ctx.fillRect(x0, y1 - 0.9, x1 - x0, 0.9);
      if (r() < 0.12) {                                  // трещина
        ctx.beginPath(); ctx.moveTo(x0 + r() * (x1 - x0), y0); ctx.lineTo(x0 + r() * (x1 - x0), (y0 + y1) / 2); ctx.lineTo(x0 + r() * (x1 - x0), y1);
        ctx.strokeStyle = 'rgba(10,10,12,.8)'; ctx.lineWidth = 0.7; ctx.stroke();
      }
      xx += bw;
    }
    yy += bh;
  }
  const n = Math.min(900, (w * h / 7) | 0);              // микро-зернистость
  for (let i = 0; i < n; i++) {
    ctx.fillStyle = r() < 0.5 ? 'rgba(255,255,255,.07)' : 'rgba(0,0,0,.14)';
    ctx.fillRect(x + r() * w, y + r() * h, 1, 1);
  }
  ctx.restore();
}

// Старый мореный дуб: доски с волокнами, щели, кованые гвозди.
export function drawAgedWood(ctx, x, y, w, h, baseColor = '#3A2618', isVertical = false, seed = 1) {
  const r = seeded(seed + (x * 5 + y * 11 | 0));
  ctx.save();
  ctx.beginPath(); ctx.rect(x, y, w, h); ctx.clip();
  ctx.fillStyle = '#28190F'; ctx.fillRect(x, y, w, h);
  const L = isVertical ? h : w, T = isVertical ? w : h;
  let p = 0;
  while (p < T) {
    const bt = 5 + r() * 4, v = (r() - 0.5) * 0.3;
    const bx = isVertical ? x + p : x, by = isVertical ? y : y + p, bw = isVertical ? bt - 0.8 : w, bh = isVertical ? h : bt - 0.8;
    ctx.fillStyle = shade(baseColor, v); ctx.fillRect(bx, by, bw, bh);
    ctx.strokeStyle = 'rgba(15,8,4,.55)'; ctx.lineWidth = 0.6;                       // волокна вдоль доски
    for (let i = 0; i < Math.max(2, bt / 2.2 | 0); i++) {
      const o = (i + 0.5) * bt / Math.max(2, bt / 2.2 | 0);
      ctx.beginPath();
      if (isVertical) { ctx.moveTo(bx + o, by); ctx.lineTo(bx + o + (r() - 0.5) * 1.6, by + L); }
      else { ctx.moveTo(bx, by + o); ctx.lineTo(bx + L, by + o + (r() - 0.5) * 1.6); }
      ctx.stroke();
    }
    ctx.fillStyle = '#12090500'; ctx.fillStyle = '#14100c';                           // кованые гвозди по краям доски
    for (const e of [2.2, L - 2.2]) {
      const nx = isVertical ? bx + bw / 2 : bx + e, ny = isVertical ? by + e : by + bh / 2;
      ctx.beginPath(); ctx.arc(nx, ny, 0.8, 0, 6.3); ctx.fill();
    }
    p += bt;
  }
  ctx.restore();
}

// Слой старения поверх готового спрайта (только по уже нарисованным пикселям): потёки, мох у основания, шум.
export function applyWeatheringAndMoss(ctx, w, h, seed = 7) {
  const r = seeded(seed);
  ctx.save();
  ctx.globalCompositeOperation = 'source-atop';
  for (let i = 0; i < Math.max(8, w / 9 | 0); i++) {                                  // потёки сырости и копоти сверху вниз
    const x = r() * w, y = r() * h * 0.6, len = 14 + r() * h * 0.35, wd = 2 + r() * 4;
    const g = ctx.createLinearGradient(0, y, 0, y + len);
    g.addColorStop(0, 'rgba(10,12,14,.25)'); g.addColorStop(1, 'rgba(10,12,14,0)');
    ctx.fillStyle = g; ctx.fillRect(x, y, wd, len);
  }
  for (let i = 0; i < Math.max(14, w / 5 | 0); i++) {                                 // мох и плесень у основания
    const x = r() * w, y = h * (0.55 + r() * 0.42), rr = 3 + r() * 8;
    const g = ctx.createRadialGradient(x, y, 0, x, y, rr);
    g.addColorStop(0, 'rgba(42,68,30,.35)'); g.addColorStop(1, 'rgba(42,68,30,0)');
    ctx.fillStyle = g; ctx.beginPath(); ctx.arc(x, y, rr, 0, 6.3); ctx.fill();
  }
  const n = (w * h / 14) | 0;                                                         // цветовой шум
  for (let i = 0; i < n; i++) {
    const v = r();
    ctx.fillStyle = v < 0.4 ? 'rgba(255,240,210,.05)' : v < 0.8 ? 'rgba(0,0,0,.09)' : 'rgba(60,80,40,.07)';
    ctx.fillRect(r() * w, r() * h, 1.2, 1.2);
  }
  ctx.restore();
}

// Площадка из разбитой телегами грязи: центр #4A3B2C → край #382C20, колеи, лужи, камешки.
export function drawMuddyGround(ctx, cx, cy, rx, ry, seed = 3) {
  const r = seeded(seed + (cx * 3 + cy | 0));
  ctx.save();
  ctx.beginPath();
  const N = 28;
  for (let i = 0; i <= N; i++) {                                                      // неровный край
    const a = i / N * 6.2832, k = 0.88 + r() * 0.2;
    const x = cx + Math.cos(a) * rx * k, y = cy + Math.sin(a) * ry * k;
    i ? ctx.lineTo(x, y) : ctx.moveTo(x, y);
  }
  ctx.closePath();
  const g = ctx.createRadialGradient(cx, cy, 2, cx, cy, Math.max(rx, ry));
  g.addColorStop(0, '#4A3B2C'); g.addColorStop(0.65, '#43352A'); g.addColorStop(1, '#382C20');
  ctx.fillStyle = g; ctx.fill();
  ctx.clip();
  for (let i = 0; i < rx * ry / 24; i++) {                                            // комки грязи
    ctx.fillStyle = r() < 0.5 ? 'rgba(20,14,8,.20)' : 'rgba(110,88,60,.16)';
    ctx.fillRect(cx + (r() * 2 - 1) * rx, cy + (r() * 2 - 1) * ry, 1 + r() * 2, 1 + r() * 1.4);
  }
  ctx.lineCap = 'round';
  for (const s of [-1, 1]) {                                                          // колеи от колёс
    ctx.beginPath(); ctx.moveTo(cx - rx * 0.85, cy + s * ry * 0.28);
    ctx.bezierCurveTo(cx - rx * 0.3, cy + s * ry * 0.18 + 3, cx + rx * 0.3, cy + s * ry * 0.4, cx + rx * 0.9, cy + s * ry * 0.3);
    ctx.strokeStyle = 'rgba(20,14,8,.5)'; ctx.lineWidth = 2.2; ctx.stroke();
    ctx.strokeStyle = 'rgba(120,96,64,.25)'; ctx.lineWidth = 0.7; ctx.stroke();
  }
  for (let i = 0; i < 3; i++) {                                                       // лужицы
    const px = cx + (r() * 1.4 - 0.7) * rx, py = cy + (r() * 1.4 - 0.7) * ry, pr = 4 + r() * 6;
    ctx.fillStyle = '#2a3640'; ctx.beginPath(); ctx.ellipse(px, py, pr, pr * 0.5, 0, 0, 6.3); ctx.fill();
    ctx.fillStyle = 'rgba(180,200,210,.25)'; ctx.beginPath(); ctx.ellipse(px - pr * 0.2, py - pr * 0.15, pr * 0.45, pr * 0.15, 0, 0, 6.3); ctx.fill();
  }
  for (let i = 0; i < 12; i++) {                                                      // мелкие камни
    const px = cx + (r() * 2 - 1) * rx * 0.9, py = cy + (r() * 2 - 1) * ry * 0.9, pr = 1 + r() * 2.2;
    ctx.fillStyle = 'rgba(0,0,0,.3)'; ctx.beginPath(); ctx.ellipse(px + 0.7, py + 0.8, pr, pr * 0.7, 0, 0, 6.3); ctx.fill();
    ctx.fillStyle = '#52565C'; ctx.beginPath(); ctx.ellipse(px, py, pr, pr * 0.7, 0, 0, 6.3); ctx.fill();
  }
  ctx.restore();
}

// Тёмная суровая цветокоррекция готового спрайта: десатурация, затемнение, холодный тон, зерно.
export function grimGrade(ctx, w, h, seed = 5) {
  const r = seeded(seed), im = ctx.getImageData(0, 0, w, h), d = im.data;
  for (let i = 0; i < d.length; i += 4) {
    if (!d[i + 3]) continue;
    const gray = d[i] * 0.3 + d[i + 1] * 0.59 + d[i + 2] * 0.11, s = 0.55, m = 0.66, n = (r() - 0.5) * 12;
    d[i] = (gray + (d[i] - gray) * s) * m * 1.03 + n;
    d[i + 1] = (gray + (d[i + 1] - gray) * s) * m + n;
    d[i + 2] = (gray + (d[i + 2] - gray) * s) * m * 0.97 + n;
  }
  ctx.putImageData(im, 0, 0);
}

// Мягкий край: слой рисуется на временном холсте и по радиусу гаснет к нулю (destination-in), без жёсткой кромки.
export function featherEllipse(ctx, cx, cy, rx, ry, draw) {
  const cv = ctx.canvas, M = ctx.getTransform();
  const t = document.createElement('canvas'); t.width = cv.width; t.height = cv.height;
  const q = t.getContext('2d'); q.setTransform(M); draw(q);
  q.setTransform(1, 0, 0, 1, 0, 0); q.globalCompositeOperation = 'destination-in';
  const X = M.a * cx + M.c * cy + M.e, Y = M.b * cx + M.d * cy + M.f, sx = M.a * rx, sy = M.d * ry;
  q.save(); q.translate(X, Y); q.scale(1, sy / sx);
  const g = q.createRadialGradient(0, 0, 0, 0, 0, sx);
  g.addColorStop(0, '#000'); g.addColorStop(0.7, '#000'); g.addColorStop(1, 'rgba(0,0,0,0)');
  q.fillStyle = g; q.fillRect(-1e4, -1e4, 2e4, 2e4); q.restore();
  ctx.save(); ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.drawImage(t, 0, 0); ctx.restore();
}

// Кромка площадки: пучки травы, кочки и камушки по периметру, чтобы граница растворялась в фоне.
export function edgeDressing(c, cx, cy, rx, ry, seed = 1) {
  const r = seeded(seed);
  c.save(); c.lineCap = 'round';
  for (let i = 0; i < 46; i++) {                                              // пучки травы
    const a = r() * Math.PI * 2, d = 0.9 + r() * 0.2, x = cx + Math.cos(a) * rx * d, y = cy + Math.sin(a) * ry * d;
    c.strokeStyle = r() < 0.5 ? '#3f5a2a' : '#5b7a3a'; c.lineWidth = 0.9;
    for (let b = -1; b <= 1; b++) {
      c.beginPath(); c.moveTo(x + b * 1.2, y);
      c.quadraticCurveTo(x + b * 1.8, y - 2, x + b * 2.6 + (r() - 0.5) * 1.5, y - 3.5 - r() * 2); c.stroke();
    }
  }
  for (let i = 0; i < 18; i++) {                                              // кочки
    const a = r() * Math.PI * 2, d = 0.95 + r() * 0.12, x = cx + Math.cos(a) * rx * d, y = cy + Math.sin(a) * ry * d, s = 2 + r() * 2.5;
    c.beginPath(); c.ellipse(x, y, s, s * 0.6, 0, 0, 6.3); c.fillStyle = 'rgba(40,32,20,.38)'; c.fill();
    c.beginPath(); c.ellipse(x - s * 0.25, y - s * 0.2, s * 0.5, s * 0.25, 0, 0, 6.3); c.fillStyle = 'rgba(150,130,96,.22)'; c.fill();
  }
  for (let i = 0; i < 22; i++) {                                              // камушки
    const a = r() * Math.PI * 2, d = 0.9 + r() * 0.2, x = cx + Math.cos(a) * rx * d, y = cy + Math.sin(a) * ry * d, s = 1 + r() * 1.6;
    c.beginPath(); c.ellipse(x + 0.6, y + 0.8, s, s * 0.7, 0, 0, 6.3); c.fillStyle = 'rgba(0,0,0,.3)'; c.fill();
    c.beginPath(); c.ellipse(x, y, s, s * 0.7, 0, 0, 6.3); c.fillStyle = '#5a5d64'; c.fill();
  }
  c.restore();
}
