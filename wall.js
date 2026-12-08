/* wall.js — «Стена с тремя башнями». Этап 1: уровень 3 (каменный).
   Canvas 2D, строгий вид сверху. Свет сверху-слева, тени вправо-вниз.
   Все цвета и размеры (доли U) лежат в CONFIG.

   Масштаб (U = 48 px при scale = 1, как в ТЗ). Для сравнения с игрой (единицы мира):
     здание (BUILD_W) ≈ 51, замок (CASTLE_W) ≈ 90, крона дерева ≈ 60–100 (map.js, лопасти r 21–29).
     Круглая башня 1 U = 48 — между зданием и замком и по размеру близка к кроне дерева.
     Форт на концах стены 1.2 U = 58 — чуть больше здания, меньше замка.
     Горы и ТД-элементы в этой проверке не учтены (нужны их размеры). */
(function (root) {
'use strict';
var TAU = Math.PI * 2;

/* ============================== CONFIG ============================== */
var CONFIG = {
  U: 48,                                        // px при scale = 1 (базовая единица)
  shadow: { dx: 0.15, dy: 0.15, alpha: 0.3 },   // тень вправо-вниз, в долях U

  colors: {
    stoneLit: '#c2bfae', stoneMid: '#a8a596', stoneDark: '#6e6c60',
    seam: '#4a483f', cornice: '#8c897b', baseStone: '#7d7a6c', outline: '#1a1a1a',
    loophole: '#2b2b2b', door: '#3b2a1a', doorFrame: '#6e6c60',
    roofLit: '#5b8bd0', roofMid: '#3f6fb5', roofDark: '#2d4f86',
    pole: '#3b2a1a', plankA: '#8a6a45', plankB: '#6e5233', plankSeam: '#3b2a1a',
    moss1: '#5f7a3a', moss2: '#4a6330', pebble: '#6a6a62',
    grass: '#3f5a2e', grassDark: '#2f4522', bush1: '#2f4522', bush2: '#26391b',
    scaffold: '#a9733a', crack: '#3a382f', smoke: 'rgb(90,90,90)', hover: 'rgba(255,255,200,0.5)',
    courtyard: '#2a2a26', flagShadow: 'rgba(0,0,0,0.25)'
  },

  // круглая башня (уровни 2+; в уровне 3 не используется: концы стены — форты)
  tower: { radius: 0.5, baseRing: 0.58, cornice: 0.54, gallery: 0.38, roofR: 0.28, merlons: 10, merlonLen: 0.12, merlonH: 0.08, roofFacets: 12 },

  // форт на концах стены: квадратный бастион со скошенными углами, плоская каменная крыша, без синего конуса
  fort: { side: 1.2, chamfer: 0.14, merlonsPerSide: 4, merlonLen: 0.12, merlonH: 0.1, courtyard: 0.4,
          gateW: 0.24, gateH: 0.3, poleH: 0.55 },

  // малая башня посередине стены, выступает наружу (нижне-левая сторона)
  smallTower: { radius: 0.25, out: 0.15, roofR: 0.14 },

  // стена: ширина 0.36 U, кладка в краях — ряд блоков 0.12 U, настил между ними
  wall: { width: 0.36, rowH: 0.12, blockW: 0.25, plankW: 0.1, merlonLen: 0.12, merlonH: 0.1, merlonGap: 0.12 },

  moss: { alpha: 0.7, minR: 0.05, maxR: 0.15, count: 26, endShare: 0.5, endRange: 0.15 },
  decor: { enabled: true, tufts: 70, bushes: 9, stones: 16 },
  flag: { period: 2, amp: 3, len: 0.3 },
  damage: { cracksBelow: 0.5, collapseBelow: 0.25, collapseFrac: 0.3, smokeCount: 6 },
  build: { time: 1.5, poles: 8 },

  // стоимости по уровням (ресурсы игры); баланс меняется здесь
  costs: { 1: { wood: 40 }, 2: { wood: 60, iron: 30 }, 3: { wood: 40, iron: 60, gold: 50 } }
};

/* ============================== помощники ============================== */
function rng(seed) {
  var a = seed >>> 0;
  return function () {
    a = (a + 0x6d2b79f5) | 0;
    var t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }

// геометрия стены между (x1,y1) и (x2,y2): все величины уже в px
function geom(x1, y1, x2, y2, scale) {
  var C = CONFIG, U = C.U * scale, dx = x2 - x1, dy = y2 - y1, L = Math.hypot(dx, dy) || 1;
  return {
    x1: x1, y1: y1, x2: x2, y2: y2, U: U, L: L, ang: Math.atan2(dy, dx),
    W: C.wall.width * U, edge: C.wall.rowH * U,
    fortSide: C.fort.side * U, chamfer: C.fort.chamfer * U,
    smR: C.smallTower.radius * U, smOut: C.smallTower.out * U
  };
}
// координаты локальной системы стены (вдоль стены = x, наружу = +y) → мир
function toWorld(g, lx, ly) {
  var c = Math.cos(g.ang), s = Math.sin(g.ang);
  return [g.x1 + c * lx - s * ly, g.y1 + s * lx + c * ly];
}
// рисует fn в локальной системе стены (начало в первой башне)
function local(ctx, g, fn) {
  ctx.save(); ctx.translate(g.x1, g.y1); ctx.rotate(g.ang); fn(ctx); ctx.restore();
}
// восьмиугольник с фасками, центр (cx, cy), сторона side
function octagon(c, cx, cy, side, ch) {
  var h = side / 2;
  c.beginPath();
  c.moveTo(cx - h + ch, cy - h); c.lineTo(cx + h - ch, cy - h); c.lineTo(cx + h, cy - h + ch);
  c.lineTo(cx + h, cy + h - ch); c.lineTo(cx + h - ch, cy + h); c.lineTo(cx - h + ch, cy + h);
  c.lineTo(cx - h, cy + h - ch); c.lineTo(cx - h, cy - h + ch); c.closePath();
}
function outlined(c, fill, lw) {
  if (fill) { c.fillStyle = fill; c.fill(); }
  c.lineWidth = lw || 1.4; c.strokeStyle = CONFIG.colors.outline; c.stroke();
}

/* ============================== слои ============================== */

// Слой 0: трава, кусты и камни вокруг (отключается CONFIG.decor.enabled)
function drawGroundDecor(ctx, g, seed) {
  var D = CONFIG.decor, C = CONFIG.colors;
  if (!D.enabled) return;
  var r = rng(seed + 11), pad = g.W * 2 + g.U * 2;
  var x0 = Math.min(g.x1, g.x2) - pad, x1 = Math.max(g.x1, g.x2) + pad;
  var y0 = Math.min(g.y1, g.y2) - pad, y1 = Math.max(g.y1, g.y2) + pad;
  var i, x, y, h, rad;
  ctx.lineWidth = 1; ctx.strokeStyle = C.grassDark;
  for (i = 0; i < D.tufts; i++) {
    x = x0 + r() * (x1 - x0); y = y0 + r() * (y1 - y0); h = g.U * (0.12 + r() * 0.1);
    ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x - 2, y - h * 0.6); ctx.moveTo(x, y); ctx.lineTo(x + 2, y - h * 0.5); ctx.stroke();
  }
  for (i = 0; i < D.bushes; i++) {
    x = x0 + r() * (x1 - x0); y = y0 + r() * (y1 - y0); rad = g.U * (0.14 + r() * 0.12);
    ctx.beginPath(); ctx.arc(x, y, rad, 0, TAU); ctx.fillStyle = r() < 0.5 ? C.bush1 : C.bush2; ctx.fill();
  }
  for (i = 0; i < D.stones; i++) {                       // мелкие камни у основания, с наружной стороны
    var t = r(), lx = t * g.L, ly = g.W / 2 + g.edge + r() * g.U * 0.3;
    var p = toWorld(g, lx, ly);
    ctx.beginPath(); ctx.ellipse(p[0], p[1], g.U * (0.03 + r() * 0.04), g.U * (0.02 + r() * 0.025), r() * TAU, 0, TAU);
    ctx.fillStyle = C.pebble; ctx.fill();
  }
}

// Слой 1: мох вдоль краёв основания, больше у башен
function drawMoss(ctx, g, seed, hp) {
  var M = CONFIG.moss, C = CONFIG.colors, r = rng(seed + 23);
  ctx.save(); ctx.globalAlpha = M.alpha;
  for (var i = 0; i < M.count; i++) {
    var t = r() < M.endShare ? (r() < 0.5 ? r() * M.endRange : 1 - r() * M.endRange) : r();
    var side = r() < 0.5 ? -1 : 1, rad = g.U * (M.minR + r() * (M.maxR - M.minR));
    var lx = t * g.L, ly = side * (g.W / 2 + rad * 0.3);
    for (var k = 0; k < 3; k++) {                        // пятно из трёх кругов
      var p = toWorld(g, lx + (r() - 0.5) * rad, ly + (r() - 0.5) * rad * 0.6);
      ctx.beginPath(); ctx.arc(p[0], p[1], rad * (0.6 + r() * 0.5), 0, TAU);
      ctx.fillStyle = r() < 0.5 ? C.moss1 : C.moss2; ctx.fill();
    }
  }
  ctx.restore();
}

// Слой 2: общая тень всех объёмов, один раз с прозрачностью (без наложения теней друг на друга)
var shadowCanvas = null;
function drawShadow(ctx, g) {
  var sh = CONFIG.shadow, ox = sh.dx * g.U, oy = sh.dy * g.U;
  var pieces = function (c) {
    c.fillStyle = '#000';
    local(c, g, function (cc) {
      cc.beginPath(); cc.rect(0, -g.W / 2, g.L, g.W); cc.fill();
      octagon(cc, 0, 0, g.fortSide, g.chamfer); cc.fill();
      octagon(cc, g.L, 0, g.fortSide, g.chamfer); cc.fill();
      cc.beginPath(); cc.arc(g.L / 2, g.W / 2 + g.smOut, g.smR, 0, TAU); cc.fill();
    });
  };
  if (typeof document === 'undefined' || !ctx.canvas || !ctx.getTransform) {   // запасной путь без временного холста
    ctx.save(); ctx.globalAlpha = sh.alpha; ctx.translate(ox, oy); pieces(ctx); ctx.restore(); return;
  }
  if (!shadowCanvas || shadowCanvas.width !== ctx.canvas.width || shadowCanvas.height !== ctx.canvas.height) {
    shadowCanvas = document.createElement('canvas');
    shadowCanvas.width = ctx.canvas.width; shadowCanvas.height = ctx.canvas.height;
  }
  var tc = shadowCanvas.getContext('2d');
  tc.setTransform(1, 0, 0, 1, 0, 0); tc.clearRect(0, 0, shadowCanvas.width, shadowCanvas.height);
  tc.setTransform(ctx.getTransform()); tc.translate(ox, oy); pieces(tc);
  ctx.save(); ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.globalAlpha = sh.alpha; ctx.drawImage(shadowCanvas, 0, 0); ctx.restore();
}

// Слой 3: тело стены — каменные борта с кладкой, как у башен (блоки 0.25 × 0.12 U, швы #4a483f)
function drawWallBody(ctx, g) {
  var C = CONFIG.colors, W = g.W, E = g.edge, bw = CONFIG.wall.blockW * g.U;
  local(ctx, g, function (c) {
    c.fillStyle = C.stoneMid; c.fillRect(0, -W / 2, g.L, W);
    c.globalAlpha = 0.5; c.fillStyle = C.stoneLit; c.fillRect(0, -W / 2, g.L, g.U * 0.03); c.globalAlpha = 1;
    c.fillStyle = C.stoneDark; c.fillRect(0, W / 2 - g.U * 0.04, g.L, g.U * 0.04);
    // кладка: два ряда по краям, вертикальные швы смещены через ряд
    c.strokeStyle = C.seam; c.lineWidth = 1;
    [[-W / 2, -W / 2 + E, 0], [W / 2 - E, W / 2, 1]].forEach(function (b) {
      c.beginPath(); c.moveTo(0, b[1]); c.lineTo(g.L, b[1]); c.stroke();
      for (var x = b[2] * bw / 2; x < g.L; x += bw) { c.beginPath(); c.moveTo(x, b[0]); c.lineTo(x, b[1]); c.stroke(); }
    });
  });
}

// Слой 4: деревянный настил между краями — доски через одну, поперечные швы каждые 0.1 U
function drawWalkway(ctx, g) {
  var C = CONFIG.colors, E = g.edge, y0 = -g.W / 2 + E, h = g.W - 2 * E, n = 3, bh = h / n;
  local(ctx, g, function (c) {
    for (var i = 0; i < n; i++) { c.fillStyle = i % 2 ? C.plankB : C.plankA; c.fillRect(0, y0 + i * bh, g.L, bh); }
    c.strokeStyle = C.plankSeam; c.globalAlpha = 0.7; c.lineWidth = 1;
    var step = CONFIG.wall.plankW * g.U;
    for (var x = step; x < g.L; x += step) { c.beginPath(); c.moveTo(x, y0); c.lineTo(x, y0 + h); c.stroke(); }
    c.globalAlpha = 1;
  });
}

// Слой 5: зубцы по обеим кромкам; при hp < 0.25 часть зубцов обрушена (детерминированно)
function drawBattlements(ctx, g, seed, hp) {
  var C = CONFIG.colors, Wc = CONFIG.wall, mL = Wc.merlonLen * g.U, mH = Wc.merlonH * g.U, step = (Wc.merlonLen + Wc.merlonGap) * g.U;
  var r = rng(seed + 37), broken = hp < CONFIG.damage.collapseBelow;
  local(ctx, g, function (c) {
    [-g.W / 2, g.W / 2].forEach(function (edgeY) {
      for (var x = 0, i = 0; x + mL <= g.L; x += step, i++) {
        var skip = r() < CONFIG.damage.collapseFrac && broken;
        if (skip) continue;
        var y0 = edgeY - mH / 2;
        c.fillStyle = C.stoneLit; c.fillRect(x, y0, mL, mH);
        c.fillStyle = 'rgba(0,0,0,0.18)'; c.fillRect(x, y0 + mH * 0.5, mL, mH * 0.5);   // нижняя половина темнее
        c.lineWidth = 1; c.strokeStyle = C.outline; c.strokeRect(x, y0, mL, mH);
      }
    });
  });
}

// Малая башня посередине стены, выступает наружу на 0.15 U; маленький синий конус
function drawSmallTower(ctx, g) {
  var C = CONFIG.colors, p = toWorld(g, g.L / 2, g.W / 2 + g.smOut);
  ctx.beginPath(); ctx.arc(p[0] + 2, p[1] + 2, g.smR, 0, TAU); ctx.fillStyle = 'rgba(0,0,0,0.2)'; ctx.fill();
  ctx.beginPath(); ctx.arc(p[0], p[1], g.smR, 0, TAU); outlined(ctx, C.stoneMid, 1.6);
  ctx.beginPath(); ctx.arc(p[0], p[1], g.smR * 0.8, 0, TAU); ctx.strokeStyle = C.cornice; ctx.lineWidth = 2; ctx.stroke();
  ctx.beginPath(); ctx.arc(p[0], p[1], CONFIG.smallTower.roofR * g.U, 0, TAU); outlined(ctx, C.roofMid, 1.2);
}

// Круглая башня (уровни 2+). В уровне 3 не вызывается: концы стены — форты.
function drawTower(ctx, cx, cy, U, state) {
  var C = CONFIG.colors, T = CONFIG.tower, t = state.time || 0;
  ctx.beginPath(); ctx.arc(cx, cy, T.radius * U * T.baseRing, 0, TAU); outlined(ctx, C.baseStone, 1.6);
  ctx.beginPath(); ctx.arc(cx, cy, T.radius * U, 0, TAU); outlined(ctx, C.stoneMid, 1.6);
  ctx.beginPath(); ctx.arc(cx, cy, T.radius * U * T.cornice, 0, TAU); outlined(ctx, C.cornice, 1.2);
  ctx.beginPath(); ctx.arc(cx, cy, T.radius * U * T.gallery, 0, TAU); ctx.strokeStyle = C.seam; ctx.lineWidth = 1; ctx.stroke();
  for (var i = 0; i < T.merlons; i++) {
    var a = i / T.merlons * TAU, mx = cx + Math.cos(a) * T.radius * U, my = cy + Math.sin(a) * T.radius * U;
    ctx.save(); ctx.translate(mx, my); ctx.rotate(a);
    ctx.fillStyle = C.stoneLit; ctx.fillRect(-T.merlonH * U / 2, -T.merlonLen * U / 2, T.merlonH * U, T.merlonLen * U);
    ctx.lineWidth = 1; ctx.strokeStyle = C.outline; ctx.strokeRect(-T.merlonH * U / 2, -T.merlonLen * U / 2, T.merlonH * U, T.merlonLen * U);
    ctx.restore();
  }
  ctx.beginPath(); ctx.arc(cx, cy, T.roofR * U, 0, TAU); outlined(ctx, C.roofMid, 1.4);
}

// Форт на конце стены: квадратный бастион со скошенными углами, плоская каменная крыша,
// зубцы по всем четырём сторонам, двор, ворота на наружной стороне. Синего конуса нет.
function drawFort(ctx, g, lx) {
  var C = CONFIG.colors, F = CONFIG.fort, side = g.fortSide, h = side / 2;
  var mL = F.merlonLen * g.U, mH = F.merlonH * g.U;
  local(ctx, g, function (c) {
    // основание и зубцы (зубцы стоят на кромке, поэтому рисуем их до внутренней части)
    octagon(c, lx, 0, side, g.chamfer); outlined(c, C.stoneMid, 1.6);
    var n = F.merlonsPerSide, sides = [[-h, 0], [h, 0], [0, -h], [0, h]];
    sides.forEach(function (s, si) {
      for (var k = 0; k < n; k++) {
        var f = (k + 0.5) / n - 0.5, cx = lx + (si < 2 ? s[0] : f * side), cy = si < 2 ? f * side : s[1];
        var w = si < 2 ? mH : mL, hh = si < 2 ? mL : mH;
        c.fillStyle = C.stoneLit; c.fillRect(cx - w / 2 + (si < 2 ? 0 : 0), cy - hh / 2, w, hh);
        c.lineWidth = 1; c.strokeStyle = C.outline; c.strokeRect(cx - w / 2, cy - hh / 2, w, hh);
      }
    });
    // плоская каменная крыша и двор
    octagon(c, lx, 0, side * 0.84, g.chamfer * 0.84); outlined(c, C.stoneLit, 1.2);
    c.fillStyle = C.courtyard; c.fillRect(lx - side * F.courtyard / 2, -side * F.courtyard / 2, side * F.courtyard, side * F.courtyard);
    c.strokeStyle = C.seam; c.lineWidth = 1;
    for (var q = -1; q <= 1; q += 2) { c.beginPath(); c.moveTo(lx - side * 0.36, q * side * 0.18); c.lineTo(lx + side * 0.36, q * side * 0.18); c.stroke(); }
    // ворота с аркой на наружной стороне (+y)
    var gw = F.gateW * g.U, gh = F.gateH * g.U;
    c.fillStyle = C.doorFrame; c.fillRect(lx - gw / 2 - 2, h - gh - 2, gw + 4, gh + 4);
    c.fillStyle = C.door; c.beginPath(); c.moveTo(lx - gw / 2, h); c.lineTo(lx - gw / 2, h - gh + gw / 2);
    c.arc(lx, h - gh + gw / 2, gw / 2, Math.PI, 0); c.lineTo(lx + gw / 2, h); c.closePath(); c.fill();
  });
}

// Флаг: в мировых координатах, колышется синусоидой (период 2 с, амплитуда 3 px на краю)
function drawFlag(ctx, px, py, U, state) {
  var C = CONFIG.colors, FL = CONFIG.flag, t = state.time || 0, len = FL.len * U;
  var w = Math.sin(t * TAU / FL.period) * FL.amp;
  ctx.beginPath(); ctx.moveTo(px, py); ctx.lineTo(px, py - U * CONFIG.fort.poleH); ctx.lineWidth = 2; ctx.strokeStyle = C.pole; ctx.stroke();
  var top = py - U * CONFIG.fort.poleH;
  ctx.beginPath(); ctx.moveTo(px, top); ctx.quadraticCurveTo(px + len / 2, top - 2 + w, px + len + w, top + 1);
  ctx.lineTo(px + len + w, top + len * 0.6); ctx.quadraticCurveTo(px + len / 2, top + len * 0.4 + w * 0.6, px, top + len * 0.7); ctx.closePath();
  outlined(ctx, C.roofMid, 0.9);
}

// Трещины при hp < 0.5 (тонкие ломаные, детерминированно)
function drawCracks(ctx, g, seed, hp) {
  if (hp >= CONFIG.damage.cracksBelow) return;
  var r = rng(seed + 53);
  local(ctx, g, function (c) {
    c.strokeStyle = CONFIG.colors.crack; c.lineWidth = 1.2;
    for (var i = 0; i < 4; i++) {
      var x = g.L * (0.1 + r() * 0.8), y = (r() - 0.5) * g.W * 0.6;
      c.beginPath(); c.moveTo(x, y);
      for (var k = 0; k < 3; k++) { x += (r() - 0.5) * g.U * 0.3; y += g.U * 0.12; c.lineTo(x, y); }
      c.stroke();
    }
  });
}

// Дым при hp < 0.25: серые круги, поднимаются вверх
function drawSmoke(ctx, wx, wy, U, state) {
  var D = CONFIG.damage, t = state.time || 0;
  for (var i = 0; i < D.smokeCount; i++) {
    var u = (t * 0.25 + i / D.smokeCount) % 1;
    ctx.beginPath(); ctx.arc(wx + Math.sin(i * 1.9 + u * 3) * U * 0.2, wy - u * U * 1.6, U * (0.1 + u * 0.25), 0, TAU);
    ctx.fillStyle = 'rgba(90,90,90,' + ((1 - u) * 0.45).toFixed(3) + ')'; ctx.fill();
  }
}

// Строительные леса, пока buildProgress < 1
function drawScaffold(ctx, g, bp) {
  if (bp >= 1) return;
  var C = CONFIG.colors, P = CONFIG.build.poles;
  local(ctx, g, function (c) {
    c.strokeStyle = C.scaffold; c.lineWidth = 2;
    for (var i = 0; i <= P; i++) {
      var x = g.L * i / P; c.beginPath(); c.moveTo(x, -g.W / 2 - g.U * 0.25); c.lineTo(x, g.W / 2 + g.U * 0.25); c.stroke();
    }
    c.lineWidth = 1.6; c.beginPath(); c.moveTo(0, -g.W / 2 - g.U * 0.25); c.lineTo(g.L, -g.W / 2 - g.U * 0.25); c.stroke();
    c.beginPath(); c.moveTo(0, g.W / 2 + g.U * 0.25); c.lineTo(g.L, g.W / 2 + g.U * 0.25); c.stroke();
  });
}

// Подсветка при наведении
function drawHover(ctx, g) {
  local(ctx, g, function (c) {
    c.strokeStyle = CONFIG.colors.hover; c.lineWidth = 2; c.strokeRect(-g.U * 0.3, -g.W / 2 - g.U * 0.3, g.L + g.U * 0.6, g.W + g.U * 0.6);
  });
}

/* ============================== главная функция ============================== */
// drawWall(ctx, x1, y1, x2, y2, level, scale, state)
// state: { hp 0..1, buildProgress 0..1, time (с), hover (bool), seed (число, по умолчанию от координат) }
function drawWall(ctx, x1, y1, x2, y2, level, scale, state) {
  state = state || {};
  var hp = clamp(state.hp == null ? 1 : state.hp, 0, 1);
  var bp = clamp(state.buildProgress == null ? 1 : state.buildProgress, 0, 1);
  var t = state.time || 0, sc = scale == null ? 1 : scale;
  var seed = state.seed != null ? state.seed : Math.round(x1 * 7 + y1 * 13 + x2 * 3 + y2 * 5);
  var g = geom(x1, y1, x2, y2, sc);
  // уровни 1–2 рисуются в этапе 3; сейчас всегда каменная версия (уровень 3)
  ctx.save();
  drawGroundDecor(ctx, g, seed);
  drawMoss(ctx, g, seed, hp);
  drawShadow(ctx, g);
  // проявление стены по buildProgress: обрезка по длине (в мировых координатах)
  ctx.save();
  var a = toWorld(g, -g.U, -g.W * 2), b = toWorld(g, g.L * bp + g.U, -g.W * 2), c2 = toWorld(g, g.L * bp + g.U, g.W * 2), d = toWorld(g, -g.U, g.W * 2);
  ctx.beginPath(); ctx.moveTo(a[0], a[1]); ctx.lineTo(b[0], b[1]); ctx.lineTo(c2[0], c2[1]); ctx.lineTo(d[0], d[1]); ctx.closePath(); ctx.clip();
  drawWallBody(ctx, g);
  drawWalkway(ctx, g);
  drawBattlements(ctx, g, seed, hp);
  drawSmallTower(ctx, g);
  ctx.restore();
  // форты на концах появляются ближе к концу строительства
  ctx.save(); ctx.globalAlpha = clamp((bp - 0.4) / 0.6, 0, 1);
  drawFort(ctx, g, 0); drawFort(ctx, g, g.L);
  ctx.restore();
  drawCracks(ctx, g, seed, hp);
  // флаги над фортами (в мировых координатах, чтобы не наклонялись вместе со стеной)
  var f1 = toWorld(g, 0, 0), f2 = toWorld(g, g.L, 0);
  if (bp >= 0.9) { drawFlag(ctx, f1[0], f1[1], g.U, state); drawFlag(ctx, f2[0], f2[1], g.U, state); }
  if (hp < CONFIG.damage.collapseBelow) { var mid = toWorld(g, g.L / 2, 0); drawSmoke(ctx, mid[0], mid[1], g.U, state); }
  drawScaffold(ctx, g, bp);
  if (state.hover) drawHover(ctx, g);
  ctx.restore();
}

/* ============================== экспорт ============================== */
var api = { drawWall: drawWall, CONFIG: CONFIG, drawTower: drawTower, drawFort: drawFort };
if (typeof module !== 'undefined' && module.exports) module.exports = api;
root.WallDraw = api;
})(typeof window !== 'undefined' ? window : globalThis);
