/* wall.js — «Стена с тремя башнями». Этап 1: уровень 3 (каменный).
   Canvas 2D, строгий вид сверху. Свет сверху-слева, тени вправо-вниз.
   Все цвета и размеры (в долях U) лежат в CONFIG. */
(function (root) {
'use strict';
var TAU = Math.PI * 2;

/* ============================== CONFIG ============================== */
var CONFIG = {
  U: 48,                                   // px при scale = 1 (диаметр главной башни)
  light: { angle: -Math.PI * 3 / 4 },      // направление ОТ объекта К свету (сверху-слева)
  shadow: { offset: 0.15, color: 'rgba(0,0,0,0.3)' },

  tower: {
    diameter: 1.0,        // U
    baseRatio: 1.16,      // кольцо крупных камней (от радиуса тела)
    corniceRatio: 1.08,   // карниз 1.08 U
    galleryRatio: 0.76,   // внутренняя граница галереи / зубцов
    roofRatio: 0.56,      // радиус крыши (диаметр 0.56 U)
    ringSeamDeg: 30,      // радиальные швы
    merlons: 10,          // зубцов по кругу
    merlonFill: 0.55,     // доля дуги, занятая зубцом
    loopholeW: 0.12,      // 0.06 U от радиуса 0.5 U
    loopholeL: 0.28,      // 0.14 U
    doorW: 0.44,          // 0.22 U
    doorD: 0.50,          // 0.25 U
    roofFacets: 12
  },
  small: { size: 0.5, protrude: 0.15, merlons: 8 },

  wall: {
    footing: 0.03,        // выступ основания за грань, U
    merlonLen: 0.16, merlonGap: 0.10,
    plankStep: 0.10,      // поперечные швы настила
    blockW: 0.25, blockH: 0.12,
    strapEvery: 1.2, strapW: 0.05
  },
  levels: {
    3: { wallWidth: 0.42, edge: 0.10 }     // ширина стены и ширина каменной кромки, U
  },

  colors: {
    stoneLight: '#c2bfae', stoneMid: '#a8a596', stoneDark: '#6e6c60',
    cornice: '#8c897b', base: '#7d7a6c', seam: '#4a483f', outline: '#1a1a1a',
    loophole: '#2b2b2b', door: '#3b2a1a', doorFrame: '#6e6c60',
    roofBase: '#3f6fb5', roofLit: '#5b8bd0', roofShade: '#2d4f86',
    flag: '#3f6fb5', pole: '#3b2a1a',
    plankA: '#8a6a45', plankB: '#6e5233', plankSeam: '#3b2a1a', strap: '#4d535c',
    mossA: '#5f7a3a', mossB: '#4a6330', pebble: '#6a6a62', crack: '#3a382f', hole: '#2b2a24',
    grass: '#3f5a2e', grassDark: '#2f4522', bush: '#2f4522', bush2: '#26391b'
  },

  moss: {
    alpha: 0.7, min: 0.05, max: 0.15,      // радиус пятна, U
    step: 0.12, base: 0.35, nearTower: 1.2, // плотность; у башен гуще
    towerCount: 10, smallCount: 4
  },
  damage: { crackAt: 0.5, ruinAt: 0.25, removeMerlons: 0.3 },
  flag: { period: 2, amp: 3, poleLen: 0.36, len: 0.22, h: 0.12 }
};

/* ============================== утилиты ============================== */
function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }
function rng(seed) {
  var a = seed >>> 0;
  return function () {
    a = (a + 0x6D2B79F5) | 0;
    var t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
function hash(n) { var x = Math.sin(n * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); }
function rgb(h) { h = h.replace('#', ''); return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)]; }
function hex(a) { return '#' + a.map(function (v) { v = clamp(Math.round(v), 0, 255).toString(16); return v.length < 2 ? '0' + v : v; }).join(''); }
function mix(a, b, t) { var A = rgb(a), B = rgb(b); return hex(A.map(function (v, i) { return v + (B[i] - v) * t; })); }
function shade(c, k) { return k >= 0 ? mix(c, '#ffffff', k) : mix(c, '#000000', -k); }
function lightK(theta) { return Math.cos(theta - CONFIG.light.angle); }   // -1..1

function makeGeom(x1, y1, x2, y2, level, scale) {
  var lv = CONFIG.levels[level] || CONFIG.levels[3];
  var u = CONFIG.U * scale, dx = x2 - x1, dy = y2 - y1;
  var g = { x1: x1, y1: y1, x2: x2, y2: y2, u: u, scale: scale, lv: lv };
  g.len = Math.hypot(dx, dy); g.a = Math.atan2(dy, dx);
  g.cos = Math.cos(g.a); g.sin = Math.sin(g.a);
  g.W = lv.wallWidth * u; g.edge = lv.edge * u; g.foot = CONFIG.wall.footing * u;
  g.R = CONFIG.tower.diameter * u / 2; g.sr = CONFIG.small.size * u / 2;
  g.side = (g.sin + g.cos) >= 0 ? 1 : -1;          // малая башня на нижне-левой стороне
  var off = g.side * (g.W / 2 + CONFIG.small.protrude * u - g.sr);
  g.small = toWorld(g, g.len / 2, off);
  return g;
}
function toWorld(g, lx, ly) { return { x: g.x1 + lx * g.cos - ly * g.sin, y: g.y1 + lx * g.sin + ly * g.cos }; }
function toLocalVec(g, dx, dy) { return { x: dx * g.cos + dy * g.sin, y: -dx * g.sin + dy * g.cos }; }
function towerPos(g, idx) { return idx ? { x: g.x2, y: g.y2 } : { x: g.x1, y: g.y1 }; }
function enter(ctx, g) { ctx.save(); ctx.translate(g.x1, g.y1); ctx.rotate(g.a); }
function blob(ctx, x, y, rad, rand) {
  var n = 7; ctx.beginPath();
  for (var i = 0; i < n; i++) {
    var an = i / n * TAU, rr = rad * (0.7 + rand() * 0.5);
    var px = x + Math.cos(an) * rr, py = y + Math.sin(an) * rr * 0.85;
    if (i) ctx.lineTo(px, py); else ctx.moveTo(px, py);
  }
  ctx.closePath(); ctx.fill();
}

/* ============================== окружение ============================== */
function drawGroundDecor(ctx, w, h) {
  var C = CONFIG.colors, r = rng(2024), i, k;
  ctx.save();
  ctx.fillStyle = C.grass; ctx.fillRect(0, 0, w, h);
  ctx.fillStyle = C.grassDark; ctx.globalAlpha = 0.45;
  for (i = 0; i < 40; i++) {
    ctx.beginPath(); ctx.ellipse(r() * w, r() * h, 20 + r() * 50, 12 + r() * 30, r() * 3, 0, TAU); ctx.fill();
  }
  ctx.globalAlpha = 1;
  for (i = 0; i < 70; i++) {          // колючие кустики-звёздочки
    var x = r() * w, y = r() * h, rad = 5 + r() * 5;
    ctx.fillStyle = i % 2 ? C.bush : C.bush2; ctx.beginPath();
    for (k = 0; k < 12; k++) {
      var an = k / 12 * TAU, rr = k % 2 ? rad * 0.4 : rad;
      var px = x + Math.cos(an) * rr, py = y + Math.sin(an) * rr;
      if (k) ctx.lineTo(px, py); else ctx.moveTo(px, py);
    }
    ctx.closePath(); ctx.fill();
  }
  for (i = 0; i < 14; i++) {          // круглые кусты
    var bx = r() * w, by = r() * h, br = 8 + r() * 7;
    ctx.fillStyle = C.bush; ctx.strokeStyle = C.bush2; ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.arc(bx, by, br, 0, TAU); ctx.fill(); ctx.stroke();
    ctx.fillStyle = shade(C.bush, 0.14); ctx.beginPath(); ctx.arc(bx - br * 0.3, by - br * 0.3, br * 0.45, 0, TAU); ctx.fill();
  }
  ctx.restore();
}

/* ============================== тень ============================== */
function drawShadow(ctx, g) {
  var off = CONFIG.shadow.offset * g.u, pad = g.foot;
  ctx.save(); ctx.fillStyle = CONFIG.shadow.color; ctx.beginPath();
  ctx.save(); ctx.translate(g.x1 + off, g.y1 + off); ctx.rotate(g.a);
  ctx.rect(0, -g.W / 2 - pad, g.len, g.W + 2 * pad); ctx.restore();
  [[g.x1, g.y1, g.R * 1.16], [g.x2, g.y2, g.R * 1.16], [g.small.x, g.small.y, g.sr * 1.16]].forEach(function (t) {
    ctx.moveTo(t[0] + off + t[2], t[1] + off);
    ctx.ellipse(t[0] + off, t[1] + off, t[2], t[2] * 0.95, 0, 0, TAU);
  });
  ctx.fill(); ctx.restore();
}

/* основание: каменный поясок и мелкие камни */
function drawBase(ctx, g) {
  var C = CONFIG.colors, r = rng(11), i, n;
  enter(ctx, g);
  ctx.fillStyle = C.base; ctx.strokeStyle = C.outline; ctx.lineWidth = 1;
  ctx.fillRect(0, -g.W / 2 - g.foot, g.len, g.W + 2 * g.foot);
  n = Math.floor(g.len / (0.16 * g.u));
  for (i = 0; i < n; i++) {
    var x = r() * g.len, sy = r() < 0.5 ? -1 : 1;
    var y = sy * (g.W / 2 + g.foot + 0.01 * g.u + r() * 0.08 * g.u), s = (0.015 + r() * 0.025) * g.u;
    ctx.fillStyle = C.pebble; ctx.beginPath(); ctx.ellipse(x, y, s * 1.3, s, r() * 3, 0, TAU); ctx.fill(); ctx.stroke();
  }
  ctx.restore();
  [[g.x1, g.y1, g.R], [g.x2, g.y2, g.R], [g.small.x, g.small.y, g.sr]].forEach(function (t) {
    var m = t[2] === g.R ? 9 : 4;
    for (var j = 0; j < m; j++) {
      var an = r() * TAU, rr = t[2] * (1.2 + r() * 0.15), s = (0.015 + r() * 0.025) * g.u;
      ctx.fillStyle = C.pebble; ctx.strokeStyle = C.outline; ctx.lineWidth = 1;
      ctx.beginPath(); ctx.ellipse(t[0] + Math.cos(an) * rr, t[1] + Math.sin(an) * rr, s * 1.3, s, r() * 3, 0, TAU); ctx.fill(); ctx.stroke();
    }
  });
}

/* ============================== кладка ============================== */
function drawStonework(ctx, x, y, w, h, o) {
  var W = CONFIG.wall, bw = W.blockW * o.u, bh = W.blockH * o.u, r = rng(o.seed || 1), ri, xx, rows = Math.ceil(h / bh);
  ctx.save(); ctx.beginPath(); ctx.rect(x, y, w, h); ctx.clip();
  ctx.fillStyle = o.base; ctx.fillRect(x, y, w, h);
  for (ri = 0; ri < rows; ri++) {
    var off = (ri % 2) * bw / 2;
    for (xx = x - off; xx < x + w; xx += bw) {
      ctx.fillStyle = shade(o.base, (r() - 0.5) * 0.12);
      ctx.fillRect(xx, y + ri * bh, bw, bh);
    }
  }
  ctx.strokeStyle = CONFIG.colors.seam; ctx.lineWidth = 1; ctx.beginPath();
  for (ri = 0; ri <= rows; ri++) { ctx.moveTo(x, y + ri * bh); ctx.lineTo(x + w, y + ri * bh); }
  for (ri = 0; ri < rows; ri++) {
    var off2 = (ri % 2) * bw / 2;
    for (xx = x - off2; xx < x + w; xx += bw) { ctx.moveTo(xx, y + ri * bh); ctx.lineTo(xx, y + (ri + 1) * bh); }
  }
  ctx.stroke(); ctx.restore();
}

/* ============================== настил ============================== */
function drawWalkway(ctx, g) {
  var C = CONFIG.colors, ww = g.W - 2 * g.edge, y0 = -ww / 2, step = CONFIG.wall.plankStep * g.u, i = 0, x;
  enter(ctx, g);
  for (x = 0; x < g.len; x += step, i++) {
    ctx.fillStyle = i % 2 ? C.plankB : C.plankA;
    ctx.fillRect(x, y0, Math.min(step, g.len - x) + 0.5, ww);
  }
  ctx.strokeStyle = C.plankSeam; ctx.lineWidth = 1; ctx.beginPath();
  for (x = 0; x <= g.len; x += step) { ctx.moveTo(x, y0); ctx.lineTo(x, y0 + ww); }
  ctx.stroke();
  var gr = ctx.createLinearGradient(0, y0, 0, y0 + ww);   // затемнение у кромок
  gr.addColorStop(0, 'rgba(0,0,0,0.20)'); gr.addColorStop(0.25, 'rgba(0,0,0,0)');
  gr.addColorStop(0.75, 'rgba(0,0,0,0)'); gr.addColorStop(1, 'rgba(0,0,0,0.20)');
  ctx.fillStyle = gr; ctx.fillRect(0, y0, g.len, ww);
  var sw = CONFIG.wall.strapW * g.u;                      // железные скобы
  ctx.fillStyle = C.strap; ctx.strokeStyle = C.outline;
  for (x = CONFIG.wall.strapEvery * g.u; x < g.len - 0.6 * g.u; x += CONFIG.wall.strapEvery * g.u) {
    ctx.fillRect(x - sw / 2, y0, sw, ww); ctx.strokeRect(x - sw / 2, y0, sw, ww);
  }
  ctx.restore();
}

/* ============================== зубцы стены ============================== */
function drawBattlements(ctx, g, state) {
  var B = CONFIG.wall, C = CONFIG.colors, D = CONFIG.damage;
  var m = B.merlonLen * g.u, gap = B.merlonGap * g.u;
  var xs = g.R * 0.85, span = g.len - 2 * g.R * 0.85;
  if (span < m) return;
  var n = Math.max(1, Math.floor((span + gap) / (m + gap)));
  var pitch = n > 1 ? (span - m) / (n - 1) : 0, startX = n > 1 ? xs : xs + (span - m) / 2;
  var ww = g.W - 2 * g.edge, ruined = state.hp < D.ruinAt;
  var sv = toLocalVec(g, 0.05 * g.u, 0.05 * g.u);
  enter(ctx, g);
  ctx.save(); ctx.beginPath(); ctx.rect(0, -ww / 2, g.len, ww); ctx.clip();   // тени зубцов на настиле
  ctx.fillStyle = 'rgba(0,0,0,0.25)';
  [-1, 1].forEach(function (sd) {
    for (var i = 0; i < n; i++) {
      if (ruined && hash(i * 2 + (sd > 0 ? 1 : 0) + 31) < D.removeMerlons) continue;
      var my = sd < 0 ? -g.W / 2 : g.W / 2 - g.edge;
      ctx.fillRect(startX + i * pitch + sv.x, my + sv.y, m, g.edge);
    }
  });
  ctx.restore();
  [-1, 1].forEach(function (sd) {
    var k = lightK(g.a + sd * Math.PI / 2);
    var top = shade(C.stoneMid, 0.10 + k * 0.06), sideC = shade(C.stoneMid, -0.18);
    for (var i = 0; i < n; i++) {
      if (ruined && hash(i * 2 + (sd > 0 ? 1 : 0) + 31) < D.removeMerlons) continue;
      var mx = startX + i * pitch, my = sd < 0 ? -g.W / 2 : g.W / 2 - g.edge, ins = 0.012 * g.u;
      ctx.fillStyle = sideC; ctx.fillRect(mx, my, m, g.edge);
      ctx.fillStyle = top; ctx.fillRect(mx + ins, my + ins, m - 2 * ins, g.edge - 2 * ins);
      ctx.strokeStyle = C.outline; ctx.lineWidth = 0.8; ctx.strokeRect(mx, my, m, g.edge);
    }
  });
  ctx.restore();
}

/* ============================== тело стены ============================== */
function drawWallBody(ctx, g, state) {
  var C = CONFIG.colors, ww = g.W - 2 * g.edge;
  enter(ctx, g);
  [-1, 1].forEach(function (sd) {
    var y = sd < 0 ? -g.W / 2 : g.W / 2 - g.edge;
    drawStonework(ctx, 0, y, g.len, g.edge, { u: g.u, base: shade(C.stoneMid, -0.08), seed: sd < 0 ? 3 : 4 });
    var k = lightK(g.a + sd * Math.PI / 2);
    ctx.fillStyle = k > 0 ? 'rgba(255,255,255,' + (k * 0.12) + ')' : 'rgba(0,0,0,' + (-k * 0.15) + ')';
    ctx.fillRect(0, y, g.len, g.edge);
  });
  ctx.restore();
  drawWalkway(ctx, g);
  drawBattlements(ctx, g, state);
  enter(ctx, g);
  ctx.strokeStyle = C.outline; ctx.lineWidth = 1.2; ctx.strokeRect(0, -g.W / 2, g.len, g.W);
  ctx.strokeStyle = C.seam; ctx.lineWidth = 1; ctx.beginPath();
  ctx.moveTo(0, -ww / 2); ctx.lineTo(g.len, -ww / 2); ctx.moveTo(0, ww / 2); ctx.lineTo(g.len, ww / 2); ctx.stroke();
  ctx.restore();
}

/* заготовка под уровни 1-2 (этап 2) */
function drawLogs() { /* этап 2: брёвна */ }

/* ============================== конус крыши ============================== */
function drawCone(ctx, cx, cy, r, col, n) {
  var L = CONFIG.light.angle, i;
  ctx.fillStyle = 'rgba(0,0,0,0.28)';                   // тень крыши
  ctx.beginPath(); ctx.arc(cx + r * 0.18, cy + r * 0.18, r, 0, TAU); ctx.fill();
  for (i = 0; i < n; i++) {
    var a0 = i / n * TAU, a1 = (i + 1) / n * TAU, t = (1 + Math.cos((a0 + a1) / 2 - L)) / 2;
    var c = t < 0.5 ? mix(col.shade, col.base, t * 2) : mix(col.base, col.lit, (t - 0.5) * 2);
    ctx.beginPath(); ctx.moveTo(cx, cy); ctx.arc(cx, cy, r, a0, a1); ctx.closePath();
    ctx.fillStyle = c; ctx.fill();
  }
  ctx.strokeStyle = shade(col.shade, -0.35); ctx.lineWidth = 1; ctx.beginPath();
  for (i = 0; i < n; i++) { var an = i / n * TAU; ctx.moveTo(cx, cy); ctx.lineTo(cx + Math.cos(an) * r, cy + Math.sin(an) * r); }
  ctx.stroke();
  ctx.strokeStyle = 'rgba(0,0,0,0.18)'; ctx.beginPath(); ctx.arc(cx, cy, r * 0.62, 0, TAU); ctx.stroke();
  ctx.strokeStyle = CONFIG.colors.outline; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.arc(cx, cy, r, 0, TAU); ctx.stroke();
  ctx.fillStyle = col.lit; ctx.beginPath(); ctx.arc(cx, cy, r * 0.08, 0, TAU); ctx.fill();
}

/* ============================== флажок ============================== */
function drawFlag(ctx, g, px, py, time, color) {
  var F = CONFIG.flag, C = CONFIG.colors, u = g.u, top = py - F.poleLen * u;
  var len = F.len * u, h = F.h * u, n = 8, A = F.amp * g.scale, i;
  function wave(t) { return A * Math.sin(time * TAU / F.period - t * 3) * t; }
  ctx.strokeStyle = C.pole; ctx.lineWidth = 2;
  ctx.beginPath(); ctx.moveTo(px, py); ctx.lineTo(px, top); ctx.stroke();
  ctx.beginPath();
  for (i = 0; i <= n; i++) { var t = i / n; ctx.lineTo(px + len * t, top + h * 0.5 * t + wave(t)); }
  for (i = n; i >= 0; i--) { var t2 = i / n; ctx.lineTo(px + len * t2, top + h - h * 0.5 * t2 + wave(t2)); }
  ctx.closePath(); ctx.fillStyle = color || C.flag; ctx.fill();
  ctx.strokeStyle = C.outline; ctx.lineWidth = 1; ctx.stroke();
  ctx.fillStyle = C.pole; ctx.beginPath(); ctx.arc(px, top, 1.8, 0, TAU); ctx.fill();
}

/* ============================== башня ============================== */
function towerBody(ctx, g, tx, ty, R, o, state) {
  var T = CONFIG.tower, C = CONFIG.colors, D = CONFIG.damage, i;
  var rBase = R * T.baseRatio, rCor = R * T.corniceRatio, rRoof = R * T.roofRatio, rGal = R * T.galleryRatio;
  function grad(r, c0, c1, c2) {
    var gr = ctx.createLinearGradient(tx - r, ty - r, tx + r, ty + r);
    gr.addColorStop(0, c0); gr.addColorStop(0.5, c1); gr.addColorStop(1, c2); return gr;
  }
  // 1. основание из крупных камней
  ctx.beginPath(); ctx.arc(tx, ty, rBase, 0, TAU);
  ctx.fillStyle = grad(rBase, shade(C.base, 0.12), C.base, shade(C.base, -0.2)); ctx.fill();
  ctx.strokeStyle = C.outline; ctx.lineWidth = 1.2; ctx.stroke();
  ctx.strokeStyle = C.seam; ctx.lineWidth = 1; ctx.beginPath();
  for (i = 0; i < o.baseStones; i++) {
    var ab = i / o.baseStones * TAU + 0.2;
    ctx.moveTo(tx + Math.cos(ab) * rCor, ty + Math.sin(ab) * rCor);
    ctx.lineTo(tx + Math.cos(ab) * rBase, ty + Math.sin(ab) * rBase);
  }
  ctx.stroke();
  // 2. карниз
  ctx.beginPath(); ctx.arc(tx, ty, rCor, 0, TAU);
  ctx.fillStyle = grad(rCor, shade(C.cornice, 0.1), C.cornice, shade(C.cornice, -0.2)); ctx.fill();
  ctx.strokeStyle = C.outline; ctx.lineWidth = 1; ctx.stroke();
  // 3. тело с градиентом
  ctx.beginPath(); ctx.arc(tx, ty, R, 0, TAU);
  ctx.fillStyle = grad(R, C.stoneLight, C.stoneMid, C.stoneDark); ctx.fill();
  ctx.strokeStyle = C.seam; ctx.stroke();
  // 4. кладка: кольцевые и радиальные швы, второе кольцо сдвинуто на полкамня
  ctx.save(); ctx.beginPath(); ctx.arc(tx, ty, R, 0, TAU); ctx.clip();
  var step = T.ringSeamDeg * Math.PI / 180;
  ctx.strokeStyle = C.seam; ctx.lineWidth = 1; ctx.beginPath();
  ctx.arc(tx, ty, rGal, 0, TAU);
  for (var an = 0; an < TAU - 1e-6; an += step) {
    ctx.moveTo(tx + Math.cos(an) * rGal, ty + Math.sin(an) * rGal);
    ctx.lineTo(tx + Math.cos(an) * R, ty + Math.sin(an) * R);
  }
  for (var an2 = step / 2; an2 < TAU; an2 += step) {
    ctx.moveTo(tx + Math.cos(an2) * rRoof, ty + Math.sin(an2) * rRoof);
    ctx.lineTo(tx + Math.cos(an2) * rGal, ty + Math.sin(an2) * rGal);
  }
  ctx.stroke();
  ctx.fillStyle = 'rgba(0,0,0,0.14)'; ctx.beginPath();     // пол галереи темнее
  ctx.arc(tx, ty, rGal, 0, TAU); ctx.arc(tx, ty, rRoof, TAU, 0, true); ctx.fill();
  ctx.restore();
  // 5. зубцы
  var N = o.merlons, pitch = TAU / N, hasDoor = o.doorAng !== null;
  var start = hasDoor ? o.doorAng + pitch / 2 : -Math.PI / 2;
  var depth = R - rGal, mw = pitch * (R + rGal) / 2 * T.merlonFill;
  var ruined = state.hp < D.ruinAt, sd = 0.04 * g.u;
  for (i = 0; i < N; i++) {
    if (ruined && hash(i * 13 + o.seed * 7) < D.removeMerlons) continue;
    var am = start + i * pitch, k = lightK(am);
    var sx = sd * Math.cos(am) + sd * Math.sin(am), sy = -sd * Math.sin(am) + sd * Math.cos(am);
    ctx.save(); ctx.translate(tx, ty); ctx.rotate(am);
    ctx.fillStyle = 'rgba(0,0,0,0.25)'; ctx.fillRect(rGal + sx - depth * 0.1, -mw / 2 + sy, depth, mw);
    ctx.fillStyle = shade(C.stoneMid, -0.18); ctx.fillRect(rGal, -mw / 2, depth, mw);
    var ins = Math.max(1, 0.012 * g.u);
    ctx.fillStyle = shade(C.stoneMid, 0.10 + k * 0.06); ctx.fillRect(rGal + ins, -mw / 2 + ins, depth - 2 * ins, mw - 2 * ins);
    ctx.strokeStyle = C.outline; ctx.lineWidth = 0.8; ctx.strokeRect(rGal, -mw / 2, depth, mw);
    ctx.restore();
  }
  // 6. бойницы в промежутках между зубцами (кроме проёма двери)
  if (o.loopholes) {
    for (i = 0; i < N; i++) {
      var ag = start - pitch / 2 + i * pitch;
      if (hasDoor && i === 0) continue;
      ctx.save(); ctx.translate(tx, ty); ctx.rotate(ag);
      ctx.fillStyle = C.loophole;
      ctx.fillRect(R * 0.72, -T.loopholeW * R / 2, T.loopholeL * R, T.loopholeW * R);
      ctx.restore();
    }
  }
  // 7. дверь на стену
  if (hasDoor) {
    var dw = T.doorW * R, dd = T.doorD * R, pad = 0.06 * R, x0 = 0.60 * R;
    ctx.save(); ctx.translate(tx, ty); ctx.rotate(o.doorAng);
    ctx.fillStyle = C.doorFrame; ctx.fillRect(x0 - pad, -dw / 2 - pad, dd + pad * 2, dw + pad * 2);
    ctx.fillStyle = C.door; ctx.fillRect(x0, -dw / 2, dd, dw);
    ctx.strokeStyle = shade(C.door, -0.4); ctx.lineWidth = 1; ctx.beginPath();
    for (i = 1; i < 4; i++) { ctx.moveTo(x0, -dw / 2 + dw * i / 4); ctx.lineTo(x0 + dd, -dw / 2 + dw * i / 4); }
    ctx.stroke();
    ctx.strokeStyle = C.outline; ctx.strokeRect(x0 - pad, -dw / 2 - pad, dd + pad * 2, dw + pad * 2);
    ctx.restore();
  }
}

function towerRoof(ctx, g, tx, ty, R, o) {
  var C = CONFIG.colors, T = CONFIG.tower;
  drawCone(ctx, tx, ty, R * T.roofRatio, { base: C.roofBase, lit: C.roofLit, shade: C.roofShade }, T.roofFacets);
  if (o.flag) drawFlag(ctx, g, tx, ty, o.time || 0, C.flag);
}

/* главная башня: idx 0 — в (x1,y1), idx 1 — в (x2,y2); part: 'body' | 'roof' */
function drawTower(ctx, g, idx, state, part) {
  var p = towerPos(g, idx);
  var o = { merlons: CONFIG.tower.merlons, doorAng: idx ? g.a + Math.PI : g.a, baseStones: 16, seed: idx + 1, loopholes: true, flag: true, time: state.time };
  if (part === 'roof') towerRoof(ctx, g, p.x, p.y, g.R, o); else towerBody(ctx, g, p.x, p.y, g.R, o, state);
}

/* малая башня посередине стены (тело + крыша, без флага и двери) */
function drawSmallTower(ctx, g, state) {
  var o = { merlons: CONFIG.small.merlons, doorAng: null, baseStones: 10, seed: 5, loopholes: false, flag: false };
  towerBody(ctx, g, g.small.x, g.small.y, g.sr, o, state);
  towerRoof(ctx, g, g.small.x, g.small.y, g.sr, o);
}

/* ============================== мох ============================== */
function drawMoss(ctx, g, state, mode) {
  var M = CONFIG.moss, C = CONFIG.colors, r = rng(mode === 'top' ? 77 : 55), i;
  ctx.save(); ctx.globalAlpha *= (mode === 'top' ? 0.6 : 1) * M.alpha;
  if (mode !== 'top') {
    enter(ctx, g);
    var n = Math.floor(g.len / (M.step * g.u));
    for (i = 0; i < n; i++) {
      var x = r() * g.len, prox = Math.max(0, 1 - Math.min(x, g.len - x) / (M.nearTower * g.u));
      if (r() > M.base + (1 - M.base) * prox) continue;
      var sy = r() < 0.5 ? -1 : 1, rad = (M.min + r() * (M.max - M.min)) * g.u;
      ctx.fillStyle = r() < 0.5 ? C.mossA : C.mossB;
      blob(ctx, x, sy * (g.W / 2 - 0.02 * g.u + r() * 0.08 * g.u), rad, r);
    }
    ctx.restore(); ctx.save(); ctx.globalAlpha *= M.alpha;
  }
  [[g.x1, g.y1, g.R, M.towerCount], [g.x2, g.y2, g.R, M.towerCount], [g.small.x, g.small.y, g.sr, M.smallCount]].forEach(function (t) {
    for (var j = 0; j < t[3]; j++) {
      var an = r() * TAU, rr = t[2] * (mode === 'top' ? 1.02 + r() * 0.06 : 1.1 + r() * 0.1);
      var rad = (M.min + r() * (M.max - M.min) * 0.6) * g.u * (mode === 'top' ? 0.6 : 1);
      ctx.fillStyle = r() < 0.5 ? C.mossA : C.mossB;
      blob(ctx, t[0] + Math.cos(an) * rr, t[1] + Math.sin(an) * rr, rad, r);
    }
  });
  ctx.restore();
}

/* ============================== трещины, выбитые камни, дым ============================== */
function drawCracks(ctx, g, state) {
  var D = CONFIG.damage, C = CONFIG.colors, hp = state.hp, i, j;
  if (hp >= D.crackAt) return;
  var k = (D.crackAt - hp) / D.crackAt, r = rng(99), u = g.u;
  enter(ctx, g);
  var nh = 1 + Math.floor(k * 5);                          // выбитые камни
  for (i = 0; i < nh; i++) {
    var hx = g.R + r() * Math.max(1, g.len - 2 * g.R), hs = r() < 0.5 ? -1 : 1;
    var hy = hs < 0 ? -g.W / 2 : g.W / 2 - g.edge;
    ctx.fillStyle = C.hole; ctx.strokeStyle = C.seam; ctx.lineWidth = 1;
    ctx.fillRect(hx, hy + g.edge * 0.15, (0.08 + r() * 0.05) * u, g.edge * 0.7);
  }
  ctx.strokeStyle = C.crack; ctx.lineWidth = 1.2;
  var nc = 2 + Math.floor(k * 6);
  for (i = 0; i < nc; i++) {
    var cx = g.R + r() * Math.max(1, g.len - 2 * g.R), cs = r() < 0.5 ? -1 : 1;
    var cy = cs * g.W / 2;
    ctx.beginPath(); ctx.moveTo(cx, cy);
    for (j = 1; j <= 3; j++) ctx.lineTo(cx + (r() - 0.5) * 0.08 * u, cy - cs * g.edge * j / 3);
    ctx.stroke();
  }
  ctx.restore();
  var tw = [[g.x1, g.y1, g.R], [g.x2, g.y2, g.R], [g.small.x, g.small.y, g.sr]];
  ctx.strokeStyle = C.crack; ctx.lineWidth = 1.2;
  tw.forEach(function (t) {
    var m = 2 + Math.floor(k * 4);
    for (var q = 0; q < m; q++) {
      var an = r() * TAU; ctx.beginPath();
      for (var s = 0; s <= 3; s++) {
        var rr = t[2] * (1 - s * 0.14), a2 = an + (r() - 0.5) * 0.18;
        ctx.lineTo(t[0] + Math.cos(a2) * rr, t[1] + Math.sin(a2) * rr);
      }
      ctx.stroke();
    }
  });
  if (hp < D.ruinAt) {                                     // дым
    var mid = toWorld(g, g.len / 2, 0);
    [[g.x1, g.y1], [g.x2, g.y2], [mid.x, mid.y]].forEach(function (c, ci) {
      for (var q = 0; q < 5; q++) {
        var ph = ((state.time || 0) * 0.35 + q / 5 + ci * 0.31) % 1;
        var px = c[0] + Math.sin(ph * 6 + q + ci) * 0.06 * u, py = c[1] - 0.1 * u - ph * 0.9 * u;
        ctx.fillStyle = 'rgba(80,80,76,' + ((1 - ph) * 0.4) + ')';
        ctx.beginPath(); ctx.arc(px, py, (0.05 + ph * 0.12) * u, 0, TAU); ctx.fill();
      }
    });
  }
}

/* ============================== главная функция ============================== */
var warned = false;
function drawWall(ctx, x1, y1, x2, y2, level, scale, state) {
  level = level || 3; scale = scale || 1;
  if (level !== 3 && !warned) { warned = true; if (root.console) console.warn('Этап 1: готов только уровень 3, рисую его.'); }
  var s = { hp: 1, buildProgress: 1, time: 0 };
  if (state) for (var key in state) s[key] = state[key];
  var g = makeGeom(x1, y1, x2, y2, 3, scale);
  ctx.save();
  ctx.globalAlpha *= clamp(s.buildProgress, 0, 1);
  drawShadow(ctx, g);                       // 1. тень
  drawBase(ctx, g);                         // 2. основание, камни
  drawMoss(ctx, g, s, 'ground');            //    мох
  drawWallBody(ctx, g, s);                  // 3. борта, настил, зубцы
  drawSmallTower(ctx, g, s);                // 4. малая башня
  drawTower(ctx, g, 0, s, 'body');          // 5. главные башни
  drawTower(ctx, g, 1, s, 'body');
  drawTower(ctx, g, 0, s, 'roof');          // 6. крыши и флажки
  drawTower(ctx, g, 1, s, 'roof');
  drawMoss(ctx, g, s, 'top');               // 7. мох, трещины, дым
  drawCracks(ctx, g, s);
  ctx.restore();
}

var API = {
  CONFIG: CONFIG, drawWall: drawWall, drawGroundDecor: drawGroundDecor, drawShadow: drawShadow,
  drawTower: drawTower, drawSmallTower: drawSmallTower, drawWallBody: drawWallBody,
  drawWalkway: drawWalkway, drawBattlements: drawBattlements, drawStonework: drawStonework,
  drawLogs: drawLogs, drawMoss: drawMoss, drawFlag: drawFlag, drawCracks: drawCracks
};
root.WallGfx = API;
if (typeof module !== 'undefined' && module.exports) module.exports = API;
})(typeof window !== 'undefined' ? window : this);
