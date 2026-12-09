/* wall.js — «Стена с тремя башнями». Этап 1: уровень 3 (каменный).
   Canvas 2D, строгий вид сверху. Свет сверху-слева, тени вправо-вниз.
   Все цвета и размеры (доли U) лежат в CONFIG.

   Масштаб (U = 48 px при scale = 1, как в ТЗ). Для сравнения с игрой (единицы мира):
     здание (BUILD_W) ≈ 51, замок (CASTLE_W) ≈ 90, крона дерева ≈ 60–100 (map.js, лопасти r 21–29).
     Круглая башня 1 U = 48 — между зданием и замком и по размеру близка к кроне дерева.
     Форт на концах стены 1.2 U = 58 — чуть больше здания, меньше замка.
     Горы и ТД-элементы в этой проверке не учтены (нужны их размеры). */
var TAU = Math.PI * 2;

/* ============================== CONFIG ============================== */
var CONFIG = {
  U: 48,                                        // px при scale = 1 (базовая единица)
  shadow: { dx: 0.15, dy: 0.15, alpha: 0.3, offscreen: false },   // тень вправо-вниз, в долях U

  colors: {
    stoneLit: '#c2bfae', stoneMid: '#a8a596', stoneDark: '#6e6c60',
    seam: '#4a483f', cornice: '#8c897b', baseStone: '#7d7a6c', outline: '#1a1a1a',
    loophole: '#2b2b2b', door: '#3b2a1a', doorFrame: '#6e6c60',
    roofLit: '#5b8bd0', roofMid: '#3f6fb5', roofDark: '#2d4f86',
    pole: '#3b2a1a', plankA: '#8a6a45', plankB: '#6e5233', plankSeam: '#3b2a1a',
    moss1: '#5f7a3a', moss2: '#4a6330', pebble: '#6a6a62',
    grass: '#3f5a2e', grassDark: '#2f4522', bush1: '#2f4522', bush2: '#26391b',
    scaffold: '#a9733a', crack: '#3a382f', smoke: 'rgb(90,90,90)', hover: 'rgba(255,255,200,0.5)',
    log: '#8a5a2b', logLit: '#a9733a', logDark: '#5e3b1a', logGap: '#2e1b0c', shingleA: '#5e3b1a', shingleB: '#4a2e14', flag1: '#9a9a8c',
    stone2: '#9a9a8c', roof2Lit: '#7292b8', roof2: '#5577a0', roof2Dark: '#3d5878',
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
  wall: { widths: { 1: 0.361, 2: 0.417, 3: 0.444, 4: 0.5 }, stoneShare: 0.4, width: 0.36, rowH: 0.12, blockW: 0.25, plankW: 0.1, merlonLen: 0.104, merlonH: 0.073, merlonGap: 0.063 },   // зубцы 5×3.5 px с шагом 8 px

  pal: {                                                         // палитры стен по уровням
    1: { logA: '#7c4d25', logLit: '#a36a38', logLine: '#241509', plank: '#694220', hoop: '#2b2d30' },
    2: { stone: '#8c867c', seam: '#3d3a35', moss: '#556e32', plank: '#8c643e', rail: '#5e3b1a' },
    3: { stone: '#99938a', seam: '#3d3a35', merlon: '#b0aaa0', walk: '#6e5a40' },
    4: { stone: '#6e6a63', seam: '#2f2d29', merlon: '#8a857c', walk: '#5a4e3c', gold: '#c9a24a', iron: '#3a3f45', spike: '#b4b8bd' }
  },
  moss: { alpha: 0.7, alpha2: 0.4, minR: 0.05, maxR: 0.15, count: 26, endShare: 0.5, endRange: 0.15 },
  decor: { enabled: true, tufts: 70, bushes: 9, stones: 16 },
  flag: { period: 2, amp: 3, len: 0.3 },
  damage: { cracksBelow: 0.5, collapseBelow: 0.25, collapseFrac: 0.3, smokeCount: 6 },
  build: { time: 1.5, poles: 8 },
  upgrade: { dust: 8, dustTime: 0.5, fade: 0.3, rMin: 6, rMax: 14 },
  badge: { r: 9, border: '#c9a24a', bg: '#2b1d12', text: '#f0e6c8' },
  gameLevel: [0, 1, 2, 3, 4, 4],                  // уровни игры 1–5 → вид стены 1–3
  // Сравнение размеров (ед. мира): здание 51, замок 90, крона дерева 60–100; башня 1 U = 48, форт 1.2 U = 58, малая башня 0.5 U = 24.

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
function geom(x1, y1, x2, y2, scale, level) {
  var C = CONFIG, U = C.U * scale, lv = level || 3, dx = x2 - x1, dy = y2 - y1, L = Math.hypot(dx, dy) || 1;
  return {
    x1: x1, y1: y1, x2: x2, y2: y2, U: U, L: L, ang: Math.atan2(dy, dx),
    lv: lv, W: (C.wall.widths[lv] || C.wall.width) * U, edge: (C.wall.widths[lv] || C.wall.width) * U * (lv === 1 ? 0.3 : lv === 2 ? 0.28 : 0.3),
    nofort: false,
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
  if (g.lv === 1) return;
  var M = CONFIG.moss, C = CONFIG.colors, r = rng(seed + 23), cnt = g.lv === 2 ? Math.round(M.count / 2) : g.lv === 4 ? Math.round(M.count * 1.6) : M.count;
  ctx.save(); ctx.globalAlpha = g.lv === 2 ? M.alpha2 : M.alpha;
  for (var i = 0; i < cnt; i++) {
    var t = r() < M.endShare ? (r() < 0.5 ? r() * M.endRange : 1 - r() * M.endRange) : r();
    t = clamp(t, 34 / g.L, 1 - 34 / g.L);                // мох не заходит на башни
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
  if (!sh.offscreen || typeof document === 'undefined' || !ctx.canvas || !ctx.getTransform) {   // запасной путь без временного холста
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

// Ряд торцов брёвен (вид сверху: круги): блик, тёмный контур, разброс размера и оттенка
function drawLogs(c, g, yc, d, seed) {
  var P = CONFIG.pal[1], r = rng(seed + Math.round(yc * 3) + 7);
  for (var x = d / 2; x < g.L; x += d) {
    var rad = d / 2 * (0.95 + r() * 0.1);
    c.beginPath(); c.arc(x, yc, rad, 0, TAU); c.fillStyle = P.logA; c.fill();
    c.beginPath(); c.arc(x - rad * 0.25, yc - rad * 0.25, rad * 0.5, 0, TAU); c.fillStyle = P.logLit; c.globalAlpha = 0.7; c.fill(); c.globalAlpha = 1;
    c.beginPath(); c.arc(x, yc, rad, 0, TAU); c.lineWidth = 0.9; c.strokeStyle = P.logLine; c.stroke();
  }
}
// Кладка блоками 0.25 × 0.12 U с чередованием в полосе y0..y1: шов, лёгкий разброс оттенка, свет сверху
function drawStonework(c, g, y0, y1, fill, odd, seam) {
  var bw = CONFIG.wall.blockW * g.U, r = rng(Math.round(y0 * 7 + 3)), x, k = 0;
  c.fillStyle = fill; c.fillRect(0, y0, g.L, y1 - y0);
  for (x = (odd ? bw / 2 : 0); x < g.L; x += bw, k++) { c.fillStyle = r() < 0.5 ? 'rgba(255,255,255,0.07)' : 'rgba(0,0,0,0.07)'; c.fillRect(x, y0, bw, y1 - y0); }
  c.strokeStyle = seam || CONFIG.colors.seam; c.lineWidth = 1;
  c.beginPath(); c.moveTo(0, (y0 + y1) / 2); c.lineTo(g.L, (y0 + y1) / 2); c.stroke();
  for (x = (odd ? bw / 2 : 0); x < g.L; x += bw) { c.beginPath(); c.moveTo(x, y0); c.lineTo(x, (y0 + y1) / 2); c.stroke(); }
  for (x = (odd ? 0 : bw / 2); x < g.L; x += bw) { c.beginPath(); c.moveTo(x, (y0 + y1) / 2); c.lineTo(x, y1); c.stroke(); }
  c.fillStyle = 'rgba(255,255,255,0.18)'; c.fillRect(0, y0, g.L, 1);
}
function drawWallBody(ctx, g, seed) {
  var C = CONFIG.colors, W = g.W, E = g.edge, d = 0.08 * g.U, P = CONFIG.pal[g.lv], x, y, r = rng(seed + 9);
  local(ctx, g, function (c) {
    c.fillStyle = g.lv === 1 ? '#5e3b1a' : C.baseStone; c.fillRect(0, -W / 2, g.L, W);      // непрозрачная подложка: трава карты не просвечивает
    if (g.lv === 1) {                                         // частокол: торцы брёвен по краям, дощатый настил в центре, два железных обруча
      c.fillStyle = P.plank; c.fillRect(0, -W / 2 + E, g.L, W - 2 * E);
      c.strokeStyle = 'rgba(38,24,12,0.75)'; c.lineWidth = 1;
      for (x = d * 1.3; x < g.L; x += d * 1.3) { c.beginPath(); c.moveTo(x, -W / 2 + E); c.lineTo(x, W / 2 - E); c.stroke(); }
      c.fillStyle = '#b8bcc2'; for (x = d * 0.65; x < g.L; x += d * 2.6) { c.fillRect(x, -W / 2 + E + 1, 1, 1); c.fillRect(x, W / 2 - E - 2, 1, 1); }   // гвозди
      for (y = -W / 2 + d / 2; y < -W / 2 + E; y += d) drawLogs(c, g, y, d, seed);
      for (y = W / 2 - d / 2; y > W / 2 - E; y -= d) drawLogs(c, g, y, d, seed + 5);
      c.strokeStyle = P.hoop; c.lineWidth = 1.6;
      [-1, 1].forEach(function (sg) { c.beginPath(); c.moveTo(0, sg * (W / 2 - E * 0.5)); c.lineTo(g.L, sg * (W / 2 - E * 0.5)); c.stroke(); });
      return;
    }
    if (g.lv === 2) {                                         // бутовый камень по бортам, светлый деревянный настил
      c.fillStyle = P.plank; c.fillRect(0, -W / 2, g.L, W);
      drawStonework(c, g, -W / 2, -W / 2 + E, P.stone, 0, P.seam); drawStonework(c, g, W / 2 - E, W / 2, P.stone, 1, P.seam);
      c.strokeStyle = 'rgba(60,38,16,0.55)'; c.lineWidth = 1;
      for (x = d * 1.4; x < g.L; x += d * 1.4) { c.beginPath(); c.moveTo(x, -W / 2 + E); c.lineTo(x, W / 2 - E); c.stroke(); }
      c.fillStyle = P.moss; for (var m = 0; m < g.L / 24; m++) { c.globalAlpha = 0.8; c.beginPath(); c.arc(r() * g.L, (r() < 0.5 ? W / 2 - 1 : -W / 2 + 1), 1.2 + r() * 1.4, 0, TAU); c.fill(); } c.globalAlpha = 1;
      return;
    }
    // уровни 3–4: шахматная кладка бортов + дорожка дозорных
    drawStonework(c, g, -W / 2, -W / 2 + E / 2, P.stone, 0, P.seam); drawStonework(c, g, -W / 2 + E / 2, -W / 2 + E, P.stone, 1, P.seam);
    drawStonework(c, g, W / 2 - E, W / 2 - E / 2, P.stone, 1, P.seam); drawStonework(c, g, W / 2 - E / 2, W / 2, P.stone, 0, P.seam);
    c.fillStyle = P.walk; c.fillRect(0, -W / 2 + E, g.L, W - 2 * E);
    c.strokeStyle = 'rgba(25,18,10,0.5)'; c.lineWidth = 1;
    for (x = d * 1.5; x < g.L; x += d * 1.5) { c.beginPath(); c.moveTo(x, -W / 2 + E); c.lineTo(x, W / 2 - E); c.stroke(); }
    c.fillStyle = 'rgba(0,0,0,0.22)'; c.fillRect(0, W / 2 - E - 1.4, g.L, 1.4);
    c.strokeStyle = '#1a1817'; c.lineWidth = 1.3;                // тёмная обводка обоих краёв монолитного тела
    c.beginPath(); c.moveTo(0, -W / 2); c.lineTo(g.L, -W / 2); c.moveTo(0, W / 2); c.lineTo(g.L, W / 2); c.stroke();
    if (g.lv === 4) {                                         // гранит: контрфорсы каждые 44 px, золотые и железные стяжки
      for (x = 22; x < g.L; x += 44) { c.fillStyle = '#5c5851'; c.fillRect(x - 2.5, W / 2, 5, 3.2); c.lineWidth = 1; c.strokeStyle = C.outline; c.strokeRect(x - 2.5, W / 2, 5, 3.2); c.fillStyle = '#5c5851'; c.fillRect(x - 2.5, -W / 2 - 3.2, 5, 3.2); c.strokeRect(x - 2.5, -W / 2 - 3.2, 5, 3.2); }
      for (x = 44, y = 0; x < g.L; x += 44, y++) { c.fillStyle = y % 2 ? P.gold : P.iron; c.fillRect(x - 1, -W / 2, 2, W); }
    }
  });
}

// Слой 4: настил рисуется в drawWallBody (у каждого уровня свой); функция оставлена для структуры слоёв
function drawWalkway(ctx, g) { return; }

// Слой 5: зубцы по обеим кромкам; при hp < 0.25 часть зубцов обрушена (детерминированно)
function drawBattlements(ctx, g, seed, hp) {
  var C = CONFIG.colors, P = CONFIG.pal[g.lv], d1 = 0.08 * g.U, r = rng(seed + 37);
  if (g.lv === 1) {                                       // заострённые брёвна по кромке
    local(ctx, g, function (c) { [-1, 1].forEach(function (sg) { for (var x = d1; x < g.L; x += d1 * 2) { c.beginPath(); c.arc(x, sg * (g.W / 2 - d1 / 2), d1 * 0.5, 0, TAU); c.fillStyle = P.logLit; c.fill(); c.strokeStyle = P.logLine; c.lineWidth = 1; c.stroke(); c.beginPath(); c.arc(x, sg * (g.W / 2 - d1 / 2), d1 * 0.18, 0, TAU); c.fillStyle = P.logA; c.fill(); } }); });
    return;
  }
  if (g.lv === 2) {                                       // перила-бойницы: поручень, столбы, прорези
    local(ctx, g, function (c) { [-1, 1].forEach(function (sg) {
      c.strokeStyle = P.rail; c.lineWidth = 2; c.beginPath(); c.moveTo(0, sg * (g.W / 2 - g.edge)); c.lineTo(g.L, sg * (g.W / 2 - g.edge)); c.stroke();
      for (var x = 0; x <= g.L; x += g.U * 0.25) { c.fillStyle = P.rail; c.fillRect(x - 1.5, sg * (g.W / 2 - g.edge) - 1.5, 3, 3); c.strokeStyle = C.outline; c.lineWidth = 0.8; c.strokeRect(x - 1.5, sg * (g.W / 2 - g.edge) - 1.5, 3, 3); }
    }); });
    return;
  }
  var Wc = CONFIG.wall, mL = Wc.merlonLen * g.U, mH = Wc.merlonH * g.U * (g.lv === 4 ? 1.2 : 1), step = (Wc.merlonLen + Wc.merlonGap) * g.U, broken = hp < CONFIG.damage.collapseBelow;
  local(ctx, g, function (c) {
    [-1, 1].forEach(function (sg) {
      for (var x = 0; x + mL <= g.L; x += step) {
        if (broken && r() < CONFIG.damage.collapseFrac) continue;
        var y0 = sg * g.W / 2 - mH / 2 - sg * mH * 0.15;
        c.fillStyle = 'rgba(0,0,0,0.3)'; c.fillRect(x + 1.6, y0 + 1.8 * (sg > 0 ? 1 : 1), mL, mH);            // падающая тень на настил (вправо-вниз)
        c.fillStyle = P.merlon; c.fillRect(x, y0, mL, mH);
        c.fillStyle = 'rgba(255,255,255,0.3)'; c.fillRect(x, y0, mL, 1.4); c.fillRect(x, y0, 1.4, mH);        // светлая фаска сверху-слева
        c.fillStyle = 'rgba(0,0,0,0.2)'; c.fillRect(x + mL - 1.4, y0, 1.4, mH);
        c.lineWidth = 1; c.strokeStyle = C.outline; c.strokeRect(x, y0, mL, mH);
        c.fillStyle = C.loophole; c.fillRect(x + mL + (step - mL) / 2 - 0.6, sg * g.W / 2 - 2, 1.2, 4);        // бойница между зубцами
      }
      if (g.lv === 4 && sg === (g.spikeSide || 1)) for (var q = 6; q < g.L; q += 9) {                                            // противопехотные колья наружу
        c.beginPath(); c.moveTo(q - 1.6, sg * (g.W / 2 + 2)); c.lineTo(q, sg * (g.W / 2 + 8)); c.lineTo(q + 1.6, sg * (g.W / 2 + 2)); c.closePath(); c.fillStyle = '#6a4a28'; c.fill(); c.lineWidth = 0.8; c.strokeStyle = C.outline; c.stroke();
        c.beginPath(); c.moveTo(q - 0.9, sg * (g.W / 2 + 6)); c.lineTo(q, sg * (g.W / 2 + 9)); c.lineTo(q + 0.9, sg * (g.W / 2 + 6)); c.closePath(); c.fillStyle = P.spike; c.fill();
      }
    });
  });
}

// Малая башня посередине стены, выступает наружу на 0.15 U (1: деревянная будка 0.4 U; 2: камень по краям, дерево в центре; 3: камень + синий конус)
function drawSmallTower(ctx, g) {
  var C = CONFIG.colors, p = toWorld(g, g.L / 2, g.W / 2 + g.smOut);
  if (g.lv === 1) {
    var s = 0.4 * g.U;
    ctx.save(); ctx.translate(p[0], p[1]); ctx.rotate(g.ang);
    ctx.fillStyle = 'rgba(0,0,0,0.2)'; ctx.fillRect(-s / 2 + 2, -s / 2 + 2, s, s);
    ctx.fillStyle = C.log; ctx.fillRect(-s / 2, -s / 2, s, s); ctx.lineWidth = 1.4; ctx.strokeStyle = C.outline; ctx.strokeRect(-s / 2, -s / 2, s, s);
    ctx.fillStyle = C.shingleA; ctx.fillRect(-s * 0.36, -s * 0.36, s * 0.72, s * 0.72); ctx.fillStyle = C.shingleB; ctx.fillRect(-s * 0.36, -s * 0.36, s * 0.72, s * 0.2);
    ctx.restore();
    return;
  }
  ctx.beginPath(); ctx.arc(p[0] + 2, p[1] + 2, g.smR, 0, TAU); ctx.fillStyle = 'rgba(0,0,0,0.2)'; ctx.fill();
  ctx.beginPath(); ctx.arc(p[0], p[1], g.smR, 0, TAU); outlined(ctx, g.lv === 2 ? C.stone2 : g.lv === 4 ? CONFIG.pal[4].stone : C.stoneMid, 1.6);
  if (g.lv === 2) { ctx.beginPath(); ctx.arc(p[0], p[1], g.smR * 0.6, 0, TAU); outlined(ctx, C.plankA, 1.2); }
  else { ctx.beginPath(); ctx.arc(p[0], p[1], g.smR * 0.8, 0, TAU); ctx.strokeStyle = C.cornice; ctx.lineWidth = 2; ctx.stroke(); }
  ctx.beginPath(); ctx.arc(p[0], p[1], CONFIG.smallTower.roofR * g.U * (g.lv === 2 ? 0.8 : 1), 0, TAU); outlined(ctx, g.lv === 2 ? C.roof2 : C.roofMid, 1.2);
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
function drawFlag(ctx, px, py, U, state, lv) {
  var C = CONFIG.colors, FL = CONFIG.flag, t = state.time || 0, len = FL.len * U;
  var w = Math.sin(t * TAU / FL.period) * FL.amp;
  ctx.beginPath(); ctx.moveTo(px, py); ctx.lineTo(px, py - U * CONFIG.fort.poleH); ctx.lineWidth = 2; ctx.strokeStyle = C.pole; ctx.stroke();
  var top = py - U * CONFIG.fort.poleH;
  ctx.beginPath(); ctx.moveTo(px, top); ctx.quadraticCurveTo(px + len / 2, top - 2 + w, px + len + w, top + 1);
  ctx.lineTo(px + len + w, top + len * 0.6); ctx.quadraticCurveTo(px + len / 2, top + len * 0.4 + w * 0.6, px, top + len * 0.7); ctx.closePath();
  outlined(ctx, lv === 1 ? C.flag1 : lv === 2 ? C.roof2 : C.roofMid, 0.9);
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

// Укреплённые ворота (барбакан): проём 32 px, два пилона r 12, надвратная перемычка 7 px, двустворчатые ворота с 4 полосами и герсой.
// Ур. 1 — ворота из брёвен с двумя сторожевыми срубами. (x, y) — центр на оси стены, ang — направление стены, k — масштаб, time — секунды.
CONFIG.gate = { opening: 32, pylonR: 12, merlons: 9, bridge: 7, depth: 16, wood: '#4a321c', woodSeam: '#26180c', iron: '#3a3f45', rivet: '#8c949e', stone: '#8c867c', arch: '#7a756d' };
function brazier(ctx, bx, by, k, time, ph) {
  var fl = 0.82 + 0.18 * Math.sin(time * 9 + ph) + 0.08 * Math.sin(time * 15 + ph * 2);
  ctx.beginPath(); ctx.arc(bx, by, 5.5 * k * fl, 0, TAU); ctx.fillStyle = 'rgba(255,150,40,0.35)'; ctx.fill();
  ctx.beginPath(); ctx.arc(bx, by, 2.8 * k, 0, TAU); ctx.fillStyle = '#2b2d30'; ctx.fill(); ctx.lineWidth = 1; ctx.strokeStyle = CONFIG.colors.outline; ctx.stroke();
  ctx.beginPath(); ctx.arc(bx, by, 1.9 * k * fl, 0, TAU); ctx.fillStyle = '#ffae34'; ctx.fill();
  ctx.beginPath(); ctx.arc(bx - 0.3 * k, by - 0.4 * k, 0.9 * k * fl, 0, TAU); ctx.fillStyle = '#fff0b0'; ctx.fill();
}
function drawGate(ctx, x, y, ang, k, time, level) {
  var G = CONFIG.gate, C = CONFIG.colors, hw = G.opening / 2 * k, R = G.pylonR * k, dp = G.depth * k, i, s, O = C.outline, wood = level === 1;
  ctx.save(); ctx.translate(x, y); ctx.rotate(ang); time = time || 0;
  ctx.fillStyle = 'rgba(0,0,0,0.3)'; ctx.fillRect(-hw - R * 2 + 3, -dp / 2 + 3, hw * 2 + R * 4, dp);
  ctx.fillStyle = wood ? '#5e3b1a' : C.baseStone; ctx.fillRect(-hw - R, -dp / 2, hw * 2 + R * 2, dp);
  // створки
  for (s = -1; s <= 1; s += 2) {
    var x0 = s < 0 ? -hw : 0, i2;
    ctx.fillStyle = wood ? '#6e4522' : G.wood; ctx.fillRect(x0, -dp / 2, hw, dp);
    ctx.strokeStyle = wood ? '#241509' : G.woodSeam; ctx.lineWidth = 0.9;
    if (wood) { for (i2 = 1; i2 < 5; i2++) { var yy = -dp / 2 + dp * i2 / 5; ctx.beginPath(); ctx.moveTo(x0, yy); ctx.lineTo(x0 + hw, yy); ctx.stroke(); } }   // толстые тёсаные брёвна
    else for (i2 = 1; i2 < 6; i2++) { var xx = x0 + hw * i2 / 6; ctx.beginPath(); ctx.moveTo(xx, -dp / 2); ctx.lineTo(xx, dp / 2); ctx.stroke(); }                 // вертикальные доски
    for (i2 = 0; i2 < 4; i2++) {                                                                                                                              // 4 кованые полосы
      var by = -dp / 2 + dp * (0.1 + i2 * 0.25), bh = dp * 0.1;
      ctx.fillStyle = G.iron; ctx.fillRect(x0, by, hw, bh);
      ctx.fillStyle = G.rivet; ctx.fillRect(x0 + hw * 0.18, by + bh * 0.35, 0.9 * k, 0.9 * k); ctx.fillRect(x0 + hw * 0.55, by + bh * 0.35, 0.9 * k, 0.9 * k); ctx.fillRect(x0 + hw * 0.88, by + bh * 0.35, 0.9 * k, 0.9 * k);
    }
    if (wood) { ctx.fillStyle = G.iron; ctx.fillRect(s < 0 ? -hw : hw - 3 * k, -dp / 2, 3 * k, dp); }                                                        // петли
    ctx.lineWidth = 1.2; ctx.strokeStyle = O; ctx.strokeRect(x0, -dp / 2, hw, dp);
  }
  ctx.beginPath(); ctx.moveTo(0, -dp / 2); ctx.lineTo(0, dp / 2); ctx.lineWidth = 1.8; ctx.strokeStyle = O; ctx.stroke();                                   // центральная щель
  ctx.fillStyle = G.iron; for (i = -hw + 2 * k; i < hw; i += 3.4 * k) ctx.fillRect(i, dp / 2 - 1, 1.6 * k, 3.2 * k);                                       // зубья герсы снизу
  if (!wood) {                                                                                                                                             // надвратная перемычка с зубцами
    var bh2 = G.bridge * k, byy = -dp / 2 - 1 * k;
    ctx.fillStyle = 'rgba(0,0,0,0.28)'; ctx.fillRect(-hw + 1.5, byy + 1.8, hw * 2, bh2);
    ctx.fillStyle = G.arch; ctx.fillRect(-hw - 1, byy, hw * 2 + 2, bh2); ctx.lineWidth = 1.2; ctx.strokeStyle = O; ctx.strokeRect(-hw - 1, byy, hw * 2 + 2, bh2);
    ctx.fillStyle = 'rgba(255,255,255,0.22)'; ctx.fillRect(-hw - 1, byy, hw * 2 + 2, 1.2);
    for (i = -hw + 1.5 * k; i < hw - 2 * k; i += 4.4 * k) { ctx.fillStyle = '#9a948a'; ctx.fillRect(i, byy - 1.8 * k, 2.6 * k, 2.2 * k); ctx.lineWidth = 0.8; ctx.strokeRect(i, byy - 1.8 * k, 2.6 * k, 2.2 * k); }
  }
  // пилоны / сторожевые срубы
  for (s = -1; s <= 1; s += 2) {
    var px = s * (hw + R);
    if (wood) {                                                                   // деревянная сторожевая башенка с факелом
      var q = R * 1.7;
      ctx.fillStyle = 'rgba(0,0,0,0.25)'; ctx.fillRect(px - q / 2 + 2, -q / 2 + 2, q, q);
      ctx.fillStyle = '#6e4522'; ctx.fillRect(px - q / 2, -q / 2, q, q); ctx.lineWidth = 1.4; ctx.strokeStyle = '#241509'; ctx.strokeRect(px - q / 2, -q / 2, q, q);
      for (i = 1; i < 4; i++) { ctx.beginPath(); ctx.moveTo(px - q / 2, -q / 2 + q * i / 4); ctx.lineTo(px + q / 2, -q / 2 + q * i / 4); ctx.lineWidth = 0.8; ctx.stroke(); }
      ctx.fillStyle = '#4a2e14'; ctx.fillRect(px - q * 0.32, -q * 0.32, q * 0.64, q * 0.64); ctx.fillStyle = '#5e3b1a'; ctx.fillRect(px - q * 0.32, -q * 0.32, q * 0.64, q * 0.2);
      brazier(ctx, px, q / 2 + 1 * k, k * 0.8, time, s);
      continue;
    }
    ctx.beginPath(); ctx.arc(px + 2, 2, R, 0, TAU); ctx.fillStyle = 'rgba(0,0,0,0.28)'; ctx.fill();
    var gr = ctx.createRadialGradient ? ctx.createRadialGradient(px - R * 0.35, -R * 0.35, 1, px, 0, R) : null;
    ctx.beginPath(); ctx.arc(px, 0, R, 0, TAU);
    if (gr && gr.addColorStop) { gr.addColorStop(0, '#a7a196'); gr.addColorStop(1, '#6f6a60'); outlined(ctx, gr, 1.6); } else outlined(ctx, G.stone, 1.6);
    ctx.strokeStyle = '#3d3a35'; ctx.lineWidth = 0.8; ctx.beginPath(); ctx.arc(px, 0, R * 0.82, 0, TAU); ctx.stroke();
    for (i = 0; i < 16; i++) { var a2 = i / 16 * TAU; ctx.beginPath(); ctx.moveTo(px + Math.cos(a2) * R * 0.82, Math.sin(a2) * R * 0.82); ctx.lineTo(px + Math.cos(a2) * R, Math.sin(a2) * R); ctx.stroke(); }
    for (i = 0; i < G.merlons; i++) {
      var a = i / G.merlons * TAU; ctx.save(); ctx.translate(px + Math.cos(a) * R * 0.86, Math.sin(a) * R * 0.86); ctx.rotate(a);
      ctx.fillStyle = '#a9a398'; ctx.fillRect(-1.7 * k, -2 * k, 3.4 * k, 4 * k); ctx.lineWidth = 1; ctx.strokeStyle = O; ctx.strokeRect(-1.7 * k, -2 * k, 3.4 * k, 4 * k); ctx.restore();
    }
    ctx.beginPath(); ctx.arc(px, 0, R * 0.46, 0, TAU); ctx.fillStyle = '#26231f'; ctx.fill(); ctx.lineWidth = 1; ctx.strokeStyle = O; ctx.stroke();     // тёмный колодец крыши
    brazier(ctx, px - R * 0.45, R * 0.95, k, time, s); brazier(ctx, px + R * 0.45, R * 0.95, k, time, s + 2);                                       // две жаровни на переднем крае
  }
  ctx.restore();
}

// Пыль при улучшении: 8 серых кругов r 6–14 px, затухание 0.5 с
function drawDust(ctx, g, seed, el) {
  var U = CONFIG.upgrade; if (el == null || el >= U.dustTime) return;
  var r = rng(seed + 71), k = 1 - el / U.dustTime;
  for (var i = 0; i < U.dust; i++) {
    var p = toWorld(g, g.L * (0.1 + r() * 0.8), (r() - 0.5) * g.W * 2), rad = U.rMin + r() * (U.rMax - U.rMin);
    ctx.beginPath(); ctx.arc(p[0], p[1] - (1 - k) * 8, rad * (1 + (1 - k) * 0.5), 0, TAU); ctx.fillStyle = 'rgba(200,200,190,' + (0.6 * k).toFixed(3) + ')'; ctx.fill();
  }
}
// Бейдж уровня: круг 18 px, цифра, золотая рамка (в экранных px: pxK = 1 / масштаб камеры)
function drawBadge(ctx, wx, wy, level, pxK) {
  var B = CONFIG.badge, r = B.r * pxK;
  ctx.beginPath(); ctx.arc(wx, wy, r, 0, TAU); ctx.fillStyle = B.bg; ctx.fill(); ctx.lineWidth = 2 * pxK; ctx.strokeStyle = B.border; ctx.stroke();
  ctx.fillStyle = B.text; ctx.font = '700 ' + (11 * pxK) + 'px system-ui,sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(String(level), wx, wy + 0.5 * pxK);
}

function bodyLayers(ctx, g, seed, hp, bp) {
  drawMoss(ctx, g, seed, hp);
  drawShadow(ctx, g);
  ctx.save();
  var a = toWorld(g, -g.U, -g.W * 2), b = toWorld(g, g.L * bp + g.U, -g.W * 2), c2 = toWorld(g, g.L * bp + g.U, g.W * 2), d = toWorld(g, -g.U, g.W * 2);
  ctx.beginPath(); ctx.moveTo(a[0], a[1]); ctx.lineTo(b[0], b[1]); ctx.lineTo(c2[0], c2[1]); ctx.lineTo(d[0], d[1]); ctx.closePath(); ctx.clip();
  drawWallBody(ctx, g, seed);
  drawWalkway(ctx, g);
  drawBattlements(ctx, g, seed, hp);
  drawSmallTower(ctx, g);
  ctx.restore();
}

// drawWall(ctx, x1, y1, x2, y2, level, scale, state)
// state: { hp 0..1, buildProgress 0..1, time (с), hover, seed, noForts (форты рисует игра), noDecor, prevLevel + fade 0..1 (плавная смена), dust (с с начала улучшения), badge (1/масштаб камеры) }
function drawWall(ctx, x1, y1, x2, y2, level, scale, state) {
  state = state || {};
  level = level >= 1 && level <= 4 ? level : 3;
  var hp = clamp(state.hp == null ? 1 : state.hp, 0, 1);
  var bp = clamp(state.buildProgress == null ? 1 : state.buildProgress, 0, 1);
  var sc = scale == null ? 1 : scale;
  var seed = state.seed != null ? state.seed : Math.round(x1 * 7 + y1 * 13 + x2 * 3 + y2 * 5);
  var g = geom(x1, y1, x2, y2, sc, level);
  g.spikeSide = 1;                                                              // +1: колья на стороне +нормали (-dy, dx)
  if (state.city) { var dxw = x2 - x1, dyw = y2 - y1, dotw = ((x1 + x2) / 2 - state.city.x) * (-dyw) + ((y1 + y2) / 2 - state.city.y) * dxw; g.spikeSide = dotw >= 0 ? 1 : -1; }
  ctx.save();
  if (!state.noDecor) drawGroundDecor(ctx, g, seed);
  if (state.prevLevel && state.fade != null && state.fade < 1) {                   // crossfade 0.3 с
    ctx.save(); ctx.globalAlpha = 1 - state.fade; bodyLayers(ctx, geom(x1, y1, x2, y2, sc, state.prevLevel), seed, hp, bp); ctx.restore();
    ctx.save(); ctx.globalAlpha = state.fade; bodyLayers(ctx, g, seed, hp, bp); ctx.restore();
  } else bodyLayers(ctx, g, seed, hp, bp);
  if (!state.noForts) {
    ctx.save(); ctx.globalAlpha = clamp((bp - 0.4) / 0.6, 0, 1);
    drawFort(ctx, g, 0); drawFort(ctx, g, g.L);
    ctx.restore();
    var f1 = toWorld(g, 0, 0), f2 = toWorld(g, g.L, 0);
    if (bp >= 0.9) { drawFlag(ctx, f1[0], f1[1], g.U, state, level); drawFlag(ctx, f2[0], f2[1], g.U, state, level); }
  }
  drawCracks(ctx, g, seed, hp);
  var mid = toWorld(g, g.L / 2, 0);
  if (hp < CONFIG.damage.collapseBelow) drawSmoke(ctx, mid[0], mid[1], g.U, state);
  drawScaffold(ctx, g, bp);
  drawDust(ctx, g, seed, state.dust);
  if (state.hover) drawHover(ctx, g);
  if (state.badge && bp >= 1) drawBadge(ctx, mid[0], mid[1] - g.W, level, state.badge);
  ctx.restore();
}

// ---------- барбакан ворот (вид сверху, мировые единицы: 1 = 1 м) ----------
// Проём 32 м, два каменных пилона радиусом 11 м с зубцами по кругу, две жаровни на переднем крае,
// надвратный переход 7 м с зубцами, двустворчатые дубовые ворота с досками, 4 коваными полосами и решёткой.
const BAR = { open: 32, pylonR: 11, pylonX: 27, archW: 7, depth: 12, oak: '#4a321c', oakDark: '#2a1a0c', oakLight: '#6a4a2a', iron: '#3a3d42', ironHi: '#6b6f78', stone: '#7a756d', stoneHi: '#969188', line: '#1c1d1f' };
export function drawBarbican(ctx, x, y, ang, k = 1, time = 0) {
  const hw = BAR.open / 2 * k, dp = BAR.depth * k, px = BAR.pylonX * k, pr = BAR.pylonR * k;
  ctx.save(); ctx.translate(x, y); ctx.rotate(ang);
  // тень барбакана
  ctx.fillStyle = 'rgba(0,0,0,0.3)'; ctx.fillRect(-px - pr + 2 * k, -dp / 2 + 2 * k, (px + pr) * 2, dp);
  // надвратный переход (под зубцами, над створками)
  ctx.fillStyle = BAR.stone; ctx.fillRect(-px - pr, -dp / 2 - BAR.archW * k / 2, (px + pr) * 2, BAR.archW * k);
  ctx.fillStyle = BAR.stoneHi; ctx.fillRect(-px - pr, -dp / 2 - BAR.archW * k / 2, (px + pr) * 2, 1.2 * k);
  for (let i = -px - pr + 2 * k; i < px + pr - 2 * k; i += 4 * k) { ctx.fillStyle = BAR.stoneHi; ctx.fillRect(i, -dp / 2 - BAR.archW * k / 2 - 1.8 * k, 2.4 * k, 1.8 * k); }
  // створки: двустворчатые дубовые ворота
  for (const sg of [-1, 1]) {
    const x0 = sg < 0 ? -hw : 0;
    ctx.fillStyle = BAR.oak; ctx.fillRect(x0, -dp / 2, hw, dp);
    ctx.strokeStyle = BAR.oakDark; ctx.lineWidth = 0.7 * k;
    for (let i = 1; i < 6; i++) { const xx = x0 + hw * i / 6; ctx.beginPath(); ctx.moveTo(xx, -dp / 2); ctx.lineTo(xx, dp / 2); ctx.stroke(); }   // доски
    ctx.fillStyle = BAR.oakLight; ctx.fillRect(x0 + hw * 0.1, -dp / 2 + 1 * k, hw * 0.8, 1 * k);
    for (let i = 0; i < 4; i++) {                                                                                                            // 4 кованые полосы с заклёпками
      const yy = -dp / 2 + dp * (0.12 + i * 0.25), bh = 1.5 * k;
      ctx.fillStyle = BAR.iron; ctx.fillRect(x0, yy, hw, bh);
      ctx.fillStyle = BAR.ironHi; ctx.fillRect(x0, yy, hw, 0.5 * k);
      for (const f of [0.15, 0.5, 0.85]) { ctx.fillStyle = BAR.ironHi; ctx.beginPath(); ctx.arc(x0 + hw * f, yy + bh / 2, 0.7 * k, 0, TAU); ctx.fill(); }
    }
    ctx.strokeStyle = BAR.line; ctx.lineWidth = 1 * k; ctx.strokeRect(x0, -dp / 2, hw, dp);
  }
  // центральная щель и зубья железной решётки снизу
  ctx.strokeStyle = BAR.line; ctx.lineWidth = 1.6 * k; ctx.beginPath(); ctx.moveTo(0, -dp / 2); ctx.lineTo(0, dp / 2); ctx.stroke();
  ctx.fillStyle = BAR.iron;
  for (let i = -hw + 1.5 * k; i < hw - 1 * k; i += 3.2 * k) { ctx.beginPath(); ctx.moveTo(i, dp / 2); ctx.lineTo(i + 1.4 * k, dp / 2); ctx.lineTo(i + 0.7 * k, dp / 2 + 3 * k); ctx.fill(); }
  // пилоны: круглая кладка, зубцы по кругу, тень
  for (const sg of [-1, 1]) {
    const cx = sg * px;
    ctx.beginPath(); ctx.arc(cx + 1.5 * k, 1.5 * k, pr, 0, TAU); ctx.fillStyle = 'rgba(0,0,0,0.3)'; ctx.fill();
    ctx.beginPath(); ctx.arc(cx, 0, pr, 0, TAU); ctx.fillStyle = BAR.stone; ctx.fill(); ctx.lineWidth = 1.2 * k; ctx.strokeStyle = BAR.line; ctx.stroke();
    ctx.beginPath(); ctx.arc(cx - pr * 0.3, -pr * 0.3, pr * 0.55, 0, TAU); ctx.fillStyle = BAR.stoneHi; ctx.fill();
    ctx.fillStyle = BAR.stone; ctx.strokeStyle = BAR.line; ctx.lineWidth = 0.8 * k;
    for (let i = 0; i < 8; i++) {                                                                                                               // зубцы
      const a = i / 8 * TAU, mx = cx + Math.cos(a) * (pr + 1.4 * k), my = Math.sin(a) * (pr + 1.4 * k);
      ctx.save(); ctx.translate(mx, my); ctx.rotate(a); ctx.fillRect(-1.6 * k, -1.2 * k, 3.2 * k, 2.4 * k); ctx.strokeRect(-1.6 * k, -1.2 * k, 3.2 * k, 2.4 * k); ctx.restore();
    }
    ctx.beginPath(); ctx.arc(cx, 0, pr * 0.42, 0, TAU); ctx.fillStyle = '#5b5750'; ctx.fill();                                                 // верх башенки
  }
  // жаровни на переднем крае (+y): мерцающее пламя с оранжевым свечением
  const flick = 0.5 + 0.5 * Math.sin((time || 0) * 9);
  for (const sg of [-1, 1]) {
    const bx = sg * (BAR.open / 2 + 2) * k, by = dp / 2 + 5 * k;
    ctx.beginPath(); ctx.arc(bx, by, 6 * k, 0, TAU); ctx.fillStyle = `rgba(255,150,40,${(0.18 + 0.12 * flick).toFixed(3)})`; ctx.fill();
    ctx.beginPath(); ctx.arc(bx, by, 2.4 * k, 0, TAU); ctx.fillStyle = '#2b2d30'; ctx.fill();
    ctx.beginPath(); ctx.arc(bx, by - 0.5 * k, (1.6 + 0.6 * flick) * k, 0, TAU); ctx.fillStyle = '#ffae34'; ctx.fill();
    ctx.beginPath(); ctx.arc(bx - 0.3 * k, by - 0.8 * k, 0.7 * k, 0, TAU); ctx.fillStyle = '#fff0b0'; ctx.fill();
  }
  ctx.restore();
}

/* ============================== экспорт ============================== */
export { drawGate, drawWall, CONFIG, drawTower, drawFort, drawShadow, drawWallBody, drawWalkway, drawBattlements, drawStonework, drawLogs, drawMoss, drawFlag, drawCracks, drawSmallTower, drawGroundDecor };
export const api = { drawWall, CONFIG };
if (typeof window !== 'undefined') window.WallDraw = api;
