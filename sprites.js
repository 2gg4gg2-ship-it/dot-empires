import { ROAD_W } from './scale.js?v=450';
// Спрайты монет-жетонов и значков отрядов. Всё рисуется кодом один раз и кешируется.
// Свет всегда сверху слева, поэтому монеты рисуются без поворота (поворачивается только строй).

export const SIZE = 128;                 // сторона спрайта монеты в пикселях
export const COIN_K = 0.40;              // радиус монеты как доля SIZE (остальное — тень и запас)
export const SPRITE_SPAN = 1 / COIN_K;   // сторона спрайта в радиусах монеты
export const ICON_W = 64;                // значок отряда в плашке команды
export const ICON_H = 48;

// Эмаль команды: свой — синий, враг — красный (team 0 / team 1)
export const ENAMEL = {
  0: { main: '#2c7dff', light: '#9cc9ff', dark: '#0e3a8f' },
  1: { main: '#e2402a', light: '#ffa28f', dark: '#7d1a0e' },
};

// Металл по роду войск: base, блик, тень, цвет гравировки
export const PAL = {
  infantry:  { base: '#c9a34a', hi: '#f6dd8e', lo: '#6e5118', ink: '#4a3510' },
  sniper:    { base: '#c9a34a', hi: '#f6dd8e', lo: '#6e5118', ink: '#4a3510' },
  cavalry:   { base: '#5d6673', hi: '#aebccd', lo: '#242a32', ink: '#dfe7f1' },
  artillery: { base: '#c4cad1', hi: '#ffffff', lo: '#6a727b', ink: '#454c54' },
  tank:      { base: '#a8693b', hi: '#e6aa70', lo: '#59331a', ink: '#3d220f' },
};

const TAU = Math.PI * 2;

// ---- эмблемы: рисуются в единицах u (радиус области эмблемы), центр в (0,0) ----
const EMBLEM = {
  infantry(c, u) {
    for (const s of [-1, 1]) {
      c.save();
      c.scale(s, 1);
      c.lineCap = 'round';
      c.lineWidth = u * 0.13;
      c.beginPath(); c.moveTo(-u * 0.85, u * 0.85); c.lineTo(u * 0.95, -u * 0.95); c.stroke();   // ствол
      c.lineWidth = u * 0.30;
      c.beginPath(); c.moveTo(-u * 0.85, u * 0.85); c.lineTo(-u * 0.42, u * 0.42); c.stroke();   // приклад
      c.lineWidth = u * 0.08;
      c.beginPath(); c.moveTo(u * 0.95, -u * 0.95); c.lineTo(u * 1.02, -u * 1.10); c.stroke();   // мушка
      c.restore();
    }
  },
  sniper(c, u) {
    c.lineCap = 'round';
    c.lineWidth = u * 0.12;
    c.beginPath(); c.arc(0, 0, u * 0.72, 0, TAU); c.stroke();
    c.lineWidth = u * 0.10;
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      c.beginPath(); c.moveTo(dx * u * 0.22, dy * u * 0.22); c.lineTo(dx * u * 1.0, dy * u * 1.0); c.stroke();
    }
    c.lineWidth = u * 0.07;                                                                       // деления
    for (let k = 1; k <= 2; k++) {
      const d = u * (0.42 + k * 0.17);
      c.beginPath(); c.moveTo(d, -u * 0.09); c.lineTo(d, u * 0.09); c.stroke();
      c.beginPath(); c.moveTo(-d, -u * 0.09); c.lineTo(-d, u * 0.09); c.stroke();
    }
    c.beginPath(); c.arc(0, 0, u * 0.09, 0, TAU); c.fill();
  },
  cavalry(c, u) {
    // голова коня в профиль, смотрит влево
    c.beginPath();
    c.moveTo(u * 0.55, u * 0.95);
    c.bezierCurveTo(u * 0.50, u * 0.30, u * 0.62, -u * 0.20, u * 0.36, -u * 0.62);   // шея сзади
    c.lineTo(u * 0.34, -u * 0.98);                                                   // ухо
    c.lineTo(u * 0.12, -u * 0.66);
    c.bezierCurveTo(-u * 0.12, -u * 0.64, -u * 0.34, -u * 0.46, -u * 0.62, -u * 0.12); // лоб
    c.bezierCurveTo(-u * 0.80, u * 0.08, -u * 0.92, u * 0.26, -u * 0.80, u * 0.40);    // морда
    c.bezierCurveTo(-u * 0.66, u * 0.50, -u * 0.50, u * 0.34, -u * 0.34, u * 0.22);    // челюсть
    c.bezierCurveTo(-u * 0.14, u * 0.36, -u * 0.06, u * 0.60, -u * 0.04, u * 0.95);    // горло
    c.closePath();
    c.fill();
    c.lineWidth = u * 0.10;                                                          // грива
    c.lineCap = 'round';
    for (let k = 0; k < 4; k++) {
      c.beginPath();
      c.moveTo(u * (0.46 - k * 0.02), -u * (0.50 - k * 0.30));
      c.lineTo(u * (0.80 - k * 0.04), -u * (0.34 - k * 0.30));
      c.stroke();
    }
  },
  artillery(c, u) {
    // три ядра пирамидой
    for (const [x, y] of [[0, -0.52], [-0.55, 0.42], [0.55, 0.42]]) {
      c.beginPath(); c.arc(x * u, y * u, u * 0.52, 0, TAU); c.fill();
    }
  },
  tank(c, u) {
    const rr = (x, y, w, h, r) => { c.beginPath(); c.roundRect(x * u, y * u, w * u, h * u, r * u); };
    for (let k = 0; k < 5; k++) {                       // гусеницы с траками
      rr(-0.92 + k * 0.38, -0.66, 0.30, 0.30, 0.06); c.fill();
      rr(-0.92 + k * 0.38, 0.36, 0.30, 0.30, 0.06); c.fill();
    }
    c.lineWidth = u * 0.11;
    rr(-0.80, -0.26, 1.60, 0.52, 0.12); c.stroke();       // корпус контуром
    c.beginPath(); c.arc(-0.12 * u, 0, u * 0.27, 0, TAU); c.fill();   // башня
    c.lineCap = 'round';
    c.lineWidth = u * 0.15;
    c.beginPath(); c.moveTo(u * 0.18, 0); c.lineTo(u * 1.10, 0); c.stroke();   // орудие
  },
};

function circle(c, x, y, r) { c.beginPath(); c.arc(x, y, r, 0, TAU); }

function lin(c, x0, y0, x1, y1, stops) {
  const g = c.createLinearGradient(x0, y0, x1, y1);
  stops.forEach(([t, col]) => g.addColorStop(t, col));
  return g;
}

// гравировка: светлая кромка снизу-справа, тёмная сверху-слева, тело тёмное
function engrave(c, type, u, pal) {
  const draw = () => EMBLEM[type](c, u);
  const o = u * 0.045;
  c.save();
  c.fillStyle = c.strokeStyle = 'rgba(255,248,224,0.55)';
  c.translate(o, o * 1.3); draw();
  c.restore();
  c.save();
  c.fillStyle = c.strokeStyle = pal.ink;
  draw();
  c.restore();
  c.save();                                   // тёмная кромка сверху-слева
  c.fillStyle = c.strokeStyle = 'rgba(0,0,0,0.45)';
  c.translate(-o * 0.7, -o * 0.9); draw();
  c.restore();
  c.save();
  c.fillStyle = c.strokeStyle = pal.ink;
  draw();
  c.restore();
}

function drawCoin(type, team) {
  const cv = document.createElement('canvas');
  cv.width = cv.height = SIZE;
  const c = cv.getContext('2d');
  const pal = PAL[type];
  const en = ENAMEL[team];
  const m = SIZE / 2;
  const R = SIZE * COIN_K;

  // тень от монеты вниз вправо
  c.fillStyle = 'rgba(0,0,0,0.34)';
  circle(c, m + R * 0.16, m + R * 0.22, R * 1.0); c.fill();
  c.fillStyle = 'rgba(0,0,0,0.20)';
  circle(c, m + R * 0.10, m + R * 0.14, R * 1.06); c.fill();

  // боковая грань (толщина) снизу справа
  c.fillStyle = pal.lo;
  circle(c, m + R * 0.045, m + R * 0.07, R); c.fill();

  // ободок
  c.fillStyle = lin(c, m - R, m - R, m + R, m + R, [[0, pal.hi], [0.35, pal.base], [1, pal.lo]]);
  circle(c, m, m, R); c.fill();

  // эмалевая окантовка у края
  c.lineWidth = R * 0.085;
  c.strokeStyle = lin(c, m - R, m - R, m + R, m + R, [[0, en.light], [0.4, en.main], [1, en.dark]]);
  circle(c, m, m, R * 0.935); c.stroke();
  c.lineWidth = 1;
  c.strokeStyle = 'rgba(0,0,0,0.35)';
  circle(c, m, m, R * 0.995); c.stroke();

  // рифление: насечки по кругу
  const nt = 64;
  for (let i = 0; i < nt; i++) {
    const a = (i / nt) * TAU;
    const lit = Math.cos(a + Math.PI * 0.75);       // свет сверху слева
    c.strokeStyle = lit > 0 ? `rgba(255,255,255,${0.12 + lit * 0.45})` : `rgba(0,0,0,${0.14 - lit * 0.36})`;
    c.lineWidth = R * 0.045;
    c.beginPath();
    c.moveTo(m + Math.cos(a) * R * 0.80, m + Math.sin(a) * R * 0.80);
    c.lineTo(m + Math.cos(a) * R * 0.875, m + Math.sin(a) * R * 0.875);
    c.stroke();
  }

  // фаска: светлая сверху слева, тёмная снизу справа
  c.lineWidth = R * 0.055;
  c.strokeStyle = lin(c, m - R, m - R, m + R, m + R, [[0, 'rgba(255,255,255,0.8)'], [0.5, 'rgba(255,255,255,0)'], [1, 'rgba(0,0,0,0.55)']]);
  circle(c, m, m, R * 0.775); c.stroke();

  // внутренний утопленный диск
  const r2 = R * 0.72;
  c.fillStyle = lin(c, m - r2, m - r2, m + r2, m + r2, [[0, pal.lo], [0.25, pal.base], [0.7, pal.base], [1, pal.hi]]);
  circle(c, m, m, r2); c.fill();
  c.lineWidth = R * 0.05;
  c.strokeStyle = lin(c, m - r2, m - r2, m + r2, m + r2, [[0, 'rgba(0,0,0,0.5)'], [0.5, 'rgba(0,0,0,0)'], [1, 'rgba(255,255,255,0.65)']]);
  circle(c, m, m, r2); c.stroke();

  // мягкий блик на диске
  const g = c.createRadialGradient(m - r2 * 0.4, m - r2 * 0.45, 0, m - r2 * 0.4, m - r2 * 0.45, r2 * 0.9);
  g.addColorStop(0, 'rgba(255,255,255,0.28)');
  g.addColorStop(1, 'rgba(255,255,255,0)');
  c.fillStyle = g;
  circle(c, m, m, r2 * 0.97); c.fill();

  // мелкая «металлическая» зернистость (детерминированно)
  let seed = type.length * 131 + team * 7 + 1;
  const rnd = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296);
  for (let i = 0; i < 160; i++) {
    const a = rnd() * TAU, d = Math.sqrt(rnd()) * r2 * 0.95;
    c.fillStyle = rnd() > 0.5 ? 'rgba(255,255,255,0.10)' : 'rgba(0,0,0,0.10)';
    c.fillRect(m + Math.cos(a) * d, m + Math.sin(a) * d, 1.2, 1.2);
  }

  // эмблема
  c.save();
  c.translate(m, m);
  engrave(c, type, r2 * 0.62, pal);
  c.restore();
  return cv;
}

// значок отряда: плашка цвета команды с белой эмблемой (холст ровно ICON_W x ICON_H)
function drawIcon(type, team) {
  const cv = document.createElement('canvas');
  cv.width = ICON_W; cv.height = ICON_H;
  const c = cv.getContext('2d');
  const en = ENAMEL[team];
  c.fillStyle = 'rgba(0,0,0,0.35)';
  c.beginPath(); c.roundRect(2, 5, ICON_W - 4, ICON_H - 6, 9); c.fill();
  c.fillStyle = lin(c, 0, 0, 0, ICON_H, [[0, en.light], [0.22, en.main], [1, en.dark]]);
  c.beginPath(); c.roundRect(2, 2, ICON_W - 4, ICON_H - 6, 9); c.fill();
  c.lineWidth = 2;
  c.strokeStyle = '#f4efe0';
  c.beginPath(); c.roundRect(3.5, 3.5, ICON_W - 7, ICON_H - 9, 8); c.stroke();
  c.translate(ICON_W / 2, (ICON_H - 4) / 2 + 0.5);
  c.fillStyle = c.strokeStyle = '#ffffff';
  EMBLEM[type](c, 12.5);
  return cv;
}

// значки новых типов: палитра и эмблема берутся у ближайшего старого рода войск
for (const [t, from] of [['shieldbearer', 'infantry'], ['spearman', 'infantry'], ['scout', 'cavalry'], ['archer', 'sniper'], ['crossbowman', 'sniper'], ['battering_ram', 'tank']]) {
  PAL[t] = PAL[from]; EMBLEM[t] = EMBLEM[from];
}

export function makeSprites() {
  const coins = {}, icons = {};
  for (const type of Object.keys(PAL)) {
    for (const team of [0, 1]) {
      const key = type + ':' + team;
      coins[key] = drawCoin(type, team);
      icons[key] = drawIcon(type, team);
    }
  }
  return {
    get: (type, team) => coins[type + ':' + team],
    icon: (type, team) => icons[type + ':' + team],
  };
}

// ---------- пеший боец сверху (Iron Kings): рисуется только при запекании в кэш spriteatlas.js, в кадре не вызывается ----------
// Фигура смотрит вдоль +x, начало координат — центр плеч, кадр 40x40 (origin в (20, 29.6)); поворот по взгляду делает drawSquads.
export const SOLDIER_BOX = 40;
export const SOLDIER_VARIANTS = 6;
const SOLDIER_TONE = [1, 0.92, 1.08, 0.96, 1.04, 0.94];        // ±8% яркости одежды и брони по индексу бойца
const SK = '#181614', SLW = 1.3;                                // чёрный чернильный контур 1.2–1.5 px
const SC = {
  boot: '#4a3222', belt: '#5c3c24', steelHi: '#e4e9f0', steelLo: '#4c535e', blade: '#d6dce6',
  gold: '#c99e42', shaft: '#7a5230', stock: '#6b4223', limb: '#7b8491', quiver: '#593a22', sleeve: '#cbbba0',
  glove: '#6b462a', wood: '#8a5a2e', string: '#e6e0d0',
};
const tone = (col, k) => `rgb(${col.map(v => Math.max(0, Math.min(255, Math.round(v * k)))).join(',')})`;
function sEll(c, x, y, rx, ry, fill, lw = 0, rot = 0) {
  c.beginPath(); c.ellipse(x, y, rx, ry, rot, 0, TAU);
  if (fill) { c.fillStyle = fill; c.fill(); }
  if (lw) { c.lineWidth = lw; c.strokeStyle = SK; c.stroke(); }
}
function sLine(c, x1, y1, x2, y2, col, w) {
  c.beginPath(); c.moveTo(x1, y1); c.lineTo(x2, y2); c.strokeStyle = col; c.lineWidth = w; c.lineCap = 'round'; c.stroke();
}
const sInk = (c, x1, y1, x2, y2, col, w) => { sLine(c, x1, y1, x2, y2, SK, w + 1.3); sLine(c, x1, y1, x2, y2, col, w); };
function sPoly(c, pts, fill, lw = SLW) {
  c.beginPath(); pts.forEach(([x, y], i) => (i ? c.lineTo(x, y) : c.moveTo(x, y))); c.closePath();
  if (fill) { c.fillStyle = fill; c.fill(); }
  if (lw) { c.lineWidth = lw; c.strokeStyle = SK; c.stroke(); }
}
const sGlove = (c, x, y) => { sEll(c, x, y, 1.9, 1.7, SC.glove, 1.1); sEll(c, x + 0.3, y - 0.4, 0.6, 0.5, 'rgba(255,255,255,.22)'); };

// стальной шлем сверху: обод, купол с градиентом, ребро, заклёпки и белый блик
function sHelmet(c, x, y, r, k) {
  sEll(c, x, y, r + 0.9, r + 0.9, SC.steelLo, SLW);
  const g = c.createRadialGradient(x - r * 0.4, y - r * 0.45, 0.3, x, y, r);
  g.addColorStop(0, tone([228, 233, 240], k)); g.addColorStop(0.55, tone([154, 163, 177], k)); g.addColorStop(1, tone([76, 83, 94], k));
  sEll(c, x, y, r, r, g, 0.9);
  sLine(c, x - r + 0.8, y, x + r - 0.8, y, 'rgba(30,34,42,.55)', 0.9);
  sLine(c, x - 0.4, y - r + 0.6, x - 0.4, y + r - 0.6, 'rgba(255,255,255,.28)', 0.7);
  for (const [dx, dy] of [[-1.7, -1.7], [1.7, -1.7], [-1.7, 1.7], [1.7, 1.7]]) sEll(c, x + dx, y + dy, 0.42, 0.42, '#2b2f36');
  sEll(c, x - r * 0.38, y - r * 0.42, r * 0.34, r * 0.22, 'rgba(255,255,255,.75)', 0, -0.6);       // блик
}
// капюшон лёгкой пехоты в цвет фракции с рваным краем и бликом
function sHood(c, x, y, col) {
  c.beginPath(); c.arc(x, y, 4.3, 0, TAU); c.fillStyle = col; c.fill(); c.lineWidth = SLW; c.strokeStyle = SK; c.stroke();
  for (let q = 0; q < 4; q++) {
    const a = q / 4 * TAU + 0.4;
    sPoly(c, [[x + Math.cos(a) * 3.8, Math.sin(a) * 3.8], [x + Math.cos(a) * 5.4, Math.sin(a) * 5.4], [x + Math.cos(a + 0.4) * 3.8, Math.sin(a + 0.4) * 3.8]], col, 1);
  }
  sEll(c, x, y, 2.6, 2.6, 'rgba(0,0,0,.28)');
  sEll(c, x - 1.4, y - 1.5, 1.5, 0.9, 'rgba(255,255,255,.5)', 0, -0.6);
}
// щит сверху: цветное поле, золотой кант, герб-крест, умбон; big — широкий окованный щит щитоносца
function sShield(c, team, k, SW, th, big) {
  c.save(); c.translate(4.8 + th * 2.2, -SW * 0.45 - 0.6); c.rotate(0.45);
  const rx = big ? 9.2 : 6.4, ry = big ? 6.2 : 4.4;
  sEll(c, 0, 0, rx, ry, SC.steelLo, SLW + 0.2);                                   // железная окантовка
  sEll(c, 0, 0, rx - 1.1, ry - 1.1, tone(team, k * 1.05), 0);
  c.beginPath(); c.ellipse(0, 0, rx - 1.1, ry - 1.1, 0, 0, TAU); c.lineWidth = 0.9; c.strokeStyle = SC.gold; c.stroke();
  if (big) {                                                                       // герб: золотой крест и заклёпки по ободу
    sLine(c, -rx + 2.6, 0, rx - 2.6, 0, SC.gold, 1.5); sLine(c, 0, -ry + 1.8, 0, ry - 1.8, SC.gold, 1.5);
    for (let q = 0; q < 8; q++) { const a = q / 8 * TAU; sEll(c, Math.cos(a) * (rx - 0.7), Math.sin(a) * (ry - 0.7), 0.5, 0.5, SC.steelHi); }
  } else sLine(c, -rx + 2, 0, rx - 2, 0, '#f3efe2', 1.1);
  sEll(c, 0, 0, 1.7, 1.7, '#9aa3b1', 0.9); sEll(c, -0.5, -0.5, 0.6, 0.6, '#fff');
  c.restore();
}

export function drawSoldier(c, o) {
  const { kind, team, pose, ph, pp, variant } = o;
  const k = SOLDIER_TONE[(variant | 0) % SOLDIER_VARIANTS];
  const sw = pose === 1 ? Math.sin(ph * TAU) : 0, th = pose === 2 ? Math.sin(Math.max(0, Math.min(1, pp)) * Math.PI) : 0, dr = pose === 3 ? Math.max(0, Math.min(1, pp / 0.7)) : 0;
  const heavy = kind === 'shieldbearer', light = kind === 'archer' || kind === 'scout', SW = heavy ? 8.8 : 7.8;
  const lerp = (a, b, t) => a + (b - a) * t;
  const bodyCol = light ? tone([110, 80, 54], k) : tone(team, k * 0.9), padCol = light ? tone([150, 124, 92], k) : tone(team, k * 1.14), armCol = light ? SC.sleeve : tone(team, k);

  // мягкая круглая тень: запечена вместе с бойцом, симметрична, поэтому не зависит от поворота
  const sg = c.createRadialGradient(0.6, 0.8, 1.5, 0.6, 0.8, 9.6);
  sg.addColorStop(0, 'rgba(0,0,0,0.46)'); sg.addColorStop(0.6, 'rgba(0,0,0,0.26)'); sg.addColorStop(1, 'rgba(0,0,0,0)');
  c.fillStyle = sg; c.beginPath(); c.arc(0.6, 0.8, 9.6, 0, TAU); c.fill();

  c.save(); c.rotate(sw * 0.07 + th * 0.05);
  if (pose === 0 || pose === 1) {                                                  // ступни: попеременно вперёд-назад
    const st = pose === 1 ? sw : 0;
    sEll(c, 3.4 + st * 3, -SW * 0.35, 2.4, 1.5, SC.boot, SLW);
    sEll(c, 3.4 - st * 3, SW * 0.35, 2.4, 1.5, SC.boot, SLW);
  }
  if (kind === 'infantry' || heavy || kind === 'spearman') sShield(c, team, k, SW, th, heavy);
  sEll(c, 0, 0, 4.9, SW, bodyCol, SLW);                                            // торс
  if (light) sLine(c, -4.4, 0, 4.4, 0, SC.belt, 1.1);
  else for (let q = -2; q <= 2; q++) sLine(c, -3.6, q * SW * 0.3, 3.6, q * SW * 0.3, 'rgba(0,0,0,.22)', 0.5);

  let HR = [5.8 + th * 4.2, SW * 0.62], HL = [3.8, -SW * 0.62];
  if (kind === 'archer') { HL = [7.4, 0]; HR = [lerp(2.8, 5.4, dr), SW * 0.2]; }
  if (kind === 'spearman') { HR = [2.4, 1.0]; HL = [9.4, -0.3]; }
  if (kind === 'crossbowman') { HL = [6.2, -0.8]; HR = [1.8, 0.8]; }
  if (heavy) HL = [5.6 + th * 2.2, -SW * 0.45 - 0.6];                              // рука на рукояти щита
  sInk(c, 1.2, -SW * 0.86, HL[0], HL[1], armCol, 2.4);
  sInk(c, 1.2, SW * 0.86, HR[0], HR[1], armCol, 2.4);

  if (kind === 'infantry') {                                                       // меч: рукоять, навершие, гарда, клинок с долом
    const hx = HR[0], hy = HR[1] - 0.3 * th;
    sInk(c, hx - 2.4, hy, hx, hy, '#4a2f1c', 1.6); sEll(c, hx - 2.8, hy, 1, 1, SC.gold, 0.7);
    sLine(c, hx + 0.6, hy - 2.4, hx + 0.6, hy + 2.4, SC.gold, 1.5);
    sInk(c, hx + 1.2, hy, hx + 10.4, hy, SC.blade, 1.6); sLine(c, hx + 1.8, hy, hx + 9.4, hy, '#8a93a0', 0.5);
  } else if (heavy) {                                                              // окованный шестопёр
    const hx = HR[0] + 4.8 + th * 2, hy = HR[1];
    sInk(c, HR[0], HR[1], hx, hy, SC.shaft, 1.6);
    for (let q = 0; q < 6; q++) { const a = q / 6 * TAU; sEll(c, hx + Math.cos(a) * 1.9, hy + Math.sin(a) * 1.9, 1.15, 1.15, '#8a929e', 0.8); }
    sEll(c, hx, hy, 1.8, 1.8, '#a3abb7', 0.9);
  } else if (kind === 'spearman') {                                                // длинное копьё обеими руками, стальной наконечник, вымпел
    sInk(c, -5.5, 0.2, 16.4, 0, SC.shaft, 1.6);
    sPoly(c, [[20.2, 0], [15.8, -2.3], [16.6, 0], [15.8, 2.3]], '#dfe5ee', 1);
    sLine(c, 16.4, -0.5, 19.2, -0.1, '#ffffff', 0.6);
    sPoly(c, [[14.6, 0], [11.6, -2.2], [12.2, 0.2]], tone(team, 1.1), 0.8);       // вымпел цвета фракции
  } else if (kind === 'archer') {                                                  // изогнутый лук, тетива к правой руке, стрела, колчан
    const bx = HL[0] - 3.4;
    c.beginPath(); c.moveTo(bx - 1.2, -9); c.quadraticCurveTo(HL[0] + 4.6, 0, bx - 1.2, 9);
    c.lineCap = 'round'; c.strokeStyle = SK; c.lineWidth = 3; c.stroke(); c.strokeStyle = SC.wood; c.lineWidth = 1.5; c.stroke();
    sLine(c, bx - 1.2, -9, HR[0], HR[1], SC.string, 0.55); sLine(c, HR[0], HR[1], bx - 1.2, 9, SC.string, 0.55);
    sInk(c, HR[0], HR[1], HL[0] + 6.4, 0, SC.shaft, 0.9);
    sPoly(c, [[HL[0] + 8.4, 0], [HL[0] + 6, -1.1], [HL[0] + 6, 1.1]], '#d0d7e2', 0.7);
    sPoly(c, [[-4.8, -2.8], [-2.6, -2.8], [-2.6, 2.8], [-4.8, 2.8]], SC.quiver, 1);
    for (const q of [-1.6, 0, 1.6]) sLine(c, -3.7, q, -6.4, q - 1.2, '#f1ede2', 0.7);
  } else if (kind === 'crossbowman') {                                             // арбалет в обеих руках: ложе, дуга, тетива, болт
    sInk(c, -1.5, 0, 11.6, 0, SC.stock, 2.5);
    c.beginPath(); c.moveTo(9.4, -7.6); c.quadraticCurveTo(12.6, 0, 9.4, 7.6); c.strokeStyle = SK; c.lineWidth = 2.9; c.stroke(); c.strokeStyle = SC.limb; c.lineWidth = 1.6; c.stroke();
    sLine(c, 9.4, -7.6, 4.6, 0, SC.string, 0.55); sLine(c, 4.6, 0, 9.4, 7.6, SC.string, 0.55);
    sInk(c, 4.6, 0, 15.6, 0, SC.blade, 1.1);
    sPoly(c, [[18, 0], [15, -1.4], [15, 1.4]], '#d0d7e2', 0.7);
  } else if (kind === 'scout') {                                                   // два кинжала по бокам
    for (const [h, sg2] of [[HR, 1], [HL, -1]]) sInk(c, h[0], h[1], h[0] + 5, h[1] + sg2 * 3, SC.blade, 1.2);
  }
  sGlove(c, HL[0], HL[1]); sGlove(c, HR[0], HR[1]);                                // рукавицы поверх оружия: хват обеими руками

  for (const s2 of [-1, 1]) {                                                      // овальные наплечники цвета фракции с бликом
    const py = s2 * SW * 0.82;
    sEll(c, 0.6, py, 3.6, 2.7, padCol, SLW + 0.1);
    sEll(c, 0.2, py - 0.8, 1.7, 0.9, 'rgba(255,255,255,.4)');
    if (heavy) sLine(c, -2.4, py, 3.4, py, 'rgba(0,0,0,.35)', 0.7);
  }
  if (light) sHood(c, 1.2, 0, kind === 'scout' ? tone([61, 84, 56], k) : tone(team, k * 1.05));
  else sHelmet(c, 1.2, 0, 3.4, k);
  c.restore();
}

// ---------- оборона 2.5D: процедурные спрайты, запекаются в offscreen-canvas при первом обращении ----------
export const TOWER_WORLD = 2.6 * ROAD_W;       // радиус «зоны башни» для проверки расстояний (forts.js)
export const GATE_WORLD = 2.4 * ROAD_W;
export const FORT_K = 0.42;                                  // общий масштаб укреплений (стены, башни, ворота)
export const GATE_CLEAR = 2.2 * TOWER_WORLD * FORT_K;        // ворота не ближе этого к башням
export const TOWER_SIZE = 2.2 * TOWER_WORLD * FORT_K;        // размер спрайта башни на карте, world px (основание внизу по центру)
export const GATE_SIZE = 3.2 * GATE_WORLD * FORT_K;          // размер спрайта ворот (вдвое меньше столицы)
export const GATE_GAP = GATE_SIZE * 0.34;                    // полуширина разрыва стены под воротами
export const WALL_H = { 1: 16 * FORT_K, 2: 24 * FORT_K, 3: 32 * FORT_K }; // высота стены, world px (ось -Y)
export const TOWER_EXTRA = 14;                               // на 3-м уровне башня выше стены минимум на столько
// размер спрайта башни: видимая часть спрайта ~0.92 его стороны, на ур. 3 верх башни выше зубцов на TOWER_EXTRA
export const towerSize = lv => Math.max(TOWER_SIZE, (WALL_H[lv] + (lv === 3 ? TOWER_EXTRA : 8)) / 0.92);
const BASE_ROW = 122, OUTLINE = '#1a1c20', TAU4 = Math.PI * 2;
const LV3 = {
  1: { face: '#5c3d28', dark: '#2e1d12', light: '#7a5236', walk: '#6e4a30', roofA: '#8d6240', roofB: '#4e3220' },
  2: { face: '#8a8f98', dark: '#4b5058', light: '#b3b8bf', walk: '#a6abb3', roofA: '#4a76b8', roofB: '#13284a' },
  3: { face: '#646a73', dark: '#353a41', light: '#868d96', walk: '#7d848d', roofA: '#4a76b8', roofB: '#13284a' },
};
function drng(seed) { let a = seed >>> 0; return () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
function offc(w, h) { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; }
// зерно материала: пятна светлее и темнее основы на 10–15 %
function grain(c, w, h, rnd, n) {
  for (let i = 0; i < n; i++) {
    const sz = 1 + rnd() * 2;
    c.fillStyle = rnd() < 0.5 ? '#ffffff' : '#000000';
    c.globalAlpha = 0.10 + rnd() * 0.05;
    c.fillRect(rnd() * w, rnd() * h, sz, sz);
  }
  c.globalAlpha = 1;
}
const shadowOn = c => { c.shadowColor = 'rgba(0,0,0,0.5)'; c.shadowBlur = 6; c.shadowOffsetX = 4; c.shadowOffsetY = 5; };
const shadowOff = c => { c.shadowColor = 'transparent'; c.shadowBlur = 0; c.shadowOffsetX = 0; c.shadowOffsetY = 0; };

// фасад стены 64x64: L1 — брёвна с вертикальной штриховкой и двумя перекладинами; L2 — кирпич и тёмный цоколь; L3 — базальт, рёбра, бойницы
function bakeFace(level) {
  const S = 64, cv = offc(S, S), c = cv.getContext('2d'), P = LV3[level], r = drng(200 + level);
  c.fillStyle = P.face; c.fillRect(0, 0, S, S);
  if (level === 1) {
    for (let x = 0; x < S; x += 6) {
      c.fillStyle = (x / 6) % 2 ? P.light : P.face; c.fillRect(x, 0, 6, S);
      c.fillStyle = P.dark; c.fillRect(x, 0, 1, S);
      c.globalAlpha = 0.25; for (let y = 2; y < S; y += 5) c.fillRect(x + 1 + (y % 3), y, 1, 2); c.globalAlpha = 1;
    }
    c.fillStyle = P.dark; c.fillRect(0, 14, S, 4); c.fillRect(0, 44, S, 4);
    c.fillStyle = 'rgba(255,255,255,0.14)'; c.fillRect(0, 14, S, 1); c.fillRect(0, 44, S, 1);
  } else if (level === 2) {
    for (let row = 0; row < 8; row++) for (let col = -1; col < 5; col++) { c.fillStyle = r() < 0.5 ? P.light : P.face; c.fillRect(col * 16 + (row % 2) * 8, row * 8, 16, 8); }
    c.strokeStyle = P.dark; c.lineWidth = 1;
    for (let row = 0; row < 8; row++) for (let col = -1; col < 5; col++) c.strokeRect(col * 16 + (row % 2) * 8 + 0.5, row * 8 + 0.5, 15, 7);
    c.fillStyle = '#5a5f67'; c.fillRect(0, 56, S, 8);
  } else {
    for (let row = 0; row < 4; row++) for (let col = -1; col < 5; col++) {
      c.fillStyle = r() < 0.5 ? P.light : P.face; c.fillRect(col * 16 + (row % 2) * 8, row * 16, 16, 16);
      c.strokeStyle = P.dark; c.strokeRect(col * 16 + (row % 2) * 8 + 0.5, row * 16 + 0.5, 15, 15);
    }
    c.fillStyle = P.dark; for (let x = 0; x < S; x += 32) c.fillRect(x, 0, 3, S);
    c.fillStyle = OUTLINE; c.fillRect(14, 20, 3, 12); c.fillRect(46, 20, 3, 12);
  }
  grain(c, S, S, r, 120);
  return cv;
}

// башня 128x128: основание по центру внизу (строка 122); L1 — сруб и четырёхскатная крыша, L2/L3 — цилиндр, зубцы, конусная синяя крыша
function bakeTower(level) {
  const S = 128, cv = offc(S, S), c = cv.getContext('2d'), P = LV3[level], r = drng(300 + level), cx = 64, B = BASE_ROW;
  const bw = level === 1 ? 40 : 50, top = 50;
  c.fillStyle = 'rgba(0,0,0,0.5)'; c.beginPath(); c.ellipse(cx + 10, B + 2, bw / 2 + 6, 8, 0, 0, TAU4); c.fill();   // тень на земле
  if (level === 1) {
    c.fillStyle = P.face; c.fillRect(cx - bw / 2, top, bw, B - top);
    for (let i = 0; i < bw; i += 5) { c.fillStyle = (i / 5) % 2 ? P.light : P.face; c.fillRect(cx - bw / 2 + i, top, 5, B - top); c.fillStyle = P.dark; c.fillRect(cx - bw / 2 + i, top, 1, B - top); }
    c.fillStyle = P.dark; c.fillRect(cx - bw / 2, top + 22, bw, 3); c.fillRect(cx - bw / 2, top + 48, bw, 3);
    c.fillStyle = OUTLINE; c.fillRect(cx - 4, top + 8, 8, 8);
    c.fillStyle = P.walk; c.fillRect(cx - bw / 2 - 4, top - 4, bw + 8, 6);                                        // смотровая площадка
    c.strokeStyle = OUTLINE; c.lineWidth = 1; c.strokeRect(cx - bw / 2 - 4, top - 4, bw + 8, 6);
    const ap = top - 26, a = cx - bw / 2 - 6, b = cx + bw / 2 + 6;
    c.beginPath(); c.moveTo(a, top - 4); c.lineTo(cx, ap); c.lineTo(cx, top - 4); c.fillStyle = P.roofA; c.fill();      // двускатная дощатая крыша
    c.beginPath(); c.moveTo(b, top - 4); c.lineTo(cx, ap); c.lineTo(cx, top - 4); c.fillStyle = P.roofB; c.fill();
    c.strokeStyle = 'rgba(40,25,10,0.5)'; c.lineWidth = 1;
    for (let y = ap + 5; y < top - 4; y += 5) { c.beginPath(); c.moveTo(a + (y - ap) * 0.6, y); c.lineTo(cx, y); c.stroke(); }
    c.strokeStyle = OUTLINE; c.lineWidth = 1.2; c.beginPath(); c.moveTo(a, top - 4); c.lineTo(cx, ap); c.lineTo(b, top - 4); c.stroke();
    return cv;
  }
  const g = c.createLinearGradient(cx - bw / 2, 0, cx + bw / 2, 0);
  g.addColorStop(0, P.light); g.addColorStop(0.55, P.face); g.addColorStop(1, P.dark);
  c.beginPath(); c.moveTo(cx - bw / 2, top); c.lineTo(cx - bw / 2, B); c.ellipse(cx, B, bw / 2, 8, 0, Math.PI, 0, true); c.lineTo(cx + bw / 2, top); c.closePath();
  c.fillStyle = g; c.fill();
  c.save(); c.clip();
  c.strokeStyle = 'rgba(0,0,0,0.35)'; c.lineWidth = 1;
  for (let y = top + 6; y < B; y += 8) { c.beginPath(); c.moveTo(cx - bw / 2, y); c.lineTo(cx + bw / 2, y); c.stroke(); }
  for (let y = top; y < B; y += 16) for (let x = cx - bw / 2 - 8; x < cx + bw / 2 + 8; x += 14) { c.beginPath(); c.moveTo(x, y); c.lineTo(x, y + 8); c.stroke(); }
  c.fillStyle = OUTLINE; c.fillRect(cx - bw * 0.25, top + 12, 3, 12); c.fillRect(cx + bw * 0.12, top + 20, 3, 12);      // бойницы
  c.restore();
  c.strokeStyle = OUTLINE; c.lineWidth = 1.2;
  c.beginPath(); c.moveTo(cx - bw / 2, top); c.lineTo(cx - bw / 2, B); c.ellipse(cx, B, bw / 2, 8, 0, Math.PI, 0, true); c.lineTo(cx + bw / 2, top); c.stroke();
  c.beginPath(); c.ellipse(cx, top, bw / 2, 8, 0, 0, TAU4); c.fillStyle = P.walk; c.fill(); c.stroke();                 // верхняя площадка
  for (let i = 0; i < 9; i++) {                                                                                      // зубцы-машикули по заднему краю
    const an = Math.PI + i / 8 * Math.PI, qx = cx + Math.cos(an) * bw / 2, qy = top + Math.sin(an) * 8;
    c.fillStyle = P.light; c.fillRect(qx - 3, qy - 7, 6, 7); c.strokeStyle = OUTLINE; c.strokeRect(qx - 3, qy - 7, 6, 7);
  }
  const ap = top - (level === 3 ? 36 : 30), rb = bw / 2 + 4;
  const roof = c.createLinearGradient(cx - rb, 0, cx + rb, 0);                                                        // конус: свет слева, тень справа
  roof.addColorStop(0, P.roofA); roof.addColorStop(1, P.roofB);
  shadowOn(c);
  c.beginPath(); c.moveTo(cx, ap); c.lineTo(cx - rb, top); c.ellipse(cx, top, rb, 9, 0, Math.PI, 0, true); c.closePath(); c.fillStyle = roof; c.fill();
  shadowOff(c);
  c.strokeStyle = 'rgba(0,0,0,0.3)'; c.lineWidth = 1;
  for (let k = 1; k <= 3; k++) { const f = k / 4; c.beginPath(); c.moveTo(cx - rb * (1 - f), top - (top - ap) * f); c.lineTo(cx + rb * (1 - f), top - (top - ap) * f); c.stroke(); }   // черепица рядами
  c.strokeStyle = 'rgba(255,255,255,0.35)'; c.beginPath(); c.moveTo(cx - rb + 2, top - 1); c.lineTo(cx, ap + 2); c.stroke();                                              // блик по левому скату
  c.strokeStyle = OUTLINE; c.lineWidth = 1.2; c.beginPath(); c.moveTo(cx, ap); c.lineTo(cx - rb, top); c.ellipse(cx, top, rb, 9, 0, Math.PI, 0, true); c.lineTo(cx, ap); c.stroke();
  c.beginPath(); c.arc(cx, ap, 2, 0, TAU4); c.fillStyle = '#c9d6e6'; c.fill();                                       // шпиль
  if (level === 3) { c.strokeStyle = '#c9a34a'; c.lineWidth = 2; c.beginPath(); c.ellipse(cx, top, rb, 9, 0, 0, TAU4); c.stroke(); }   // золотая окантовка
  grain(c, S, S, r, 80);
  return cv;
}

// ворота 128x128: центральный блок с аркой проезда, две фланговые башни, крыша; L1 — деревянный амбар с воротами, L2/L3 — каменный барбакан с решёткой и синими крышами
function bakeGate(level) {
  const S = 128, cv = offc(S, S), c = cv.getContext('2d'), P = LV3[level], r = drng(400 + level), cx = 64, B = BASE_ROW;
  c.fillStyle = 'rgba(0,0,0,0.5)'; c.beginPath(); c.ellipse(cx + 10, B + 2, 52, 8, 0, 0, TAU4); c.fill();
  const bl = 36, br = 92, bt = level === 1 ? 62 : 68;
  const drawTowerAt = (x0, x1, t, roofTop) => {
    const w = x1 - x0, mx = (x0 + x1) / 2;
    c.fillStyle = P.face; c.fillRect(x0, t, w, B - t);
    c.strokeStyle = 'rgba(0,0,0,0.3)'; c.lineWidth = 1;
    for (let y = t + 6; y < B; y += 8) { c.beginPath(); c.moveTo(x0, y); c.lineTo(x1, y); c.stroke(); }
    c.fillStyle = P.walk; c.fillRect(x0 - 2, t - 4, w + 4, 5);
    for (let x = x0 - 2; x < x1 + 2; x += 5) { c.fillStyle = P.light; c.fillRect(x, t - 9, 3, 5); }
    c.strokeStyle = OUTLINE; c.lineWidth = 1; c.strokeRect(x0, t, w, B - t);
    if (level === 1) { c.fillStyle = P.roofB; c.beginPath(); c.moveTo(x0 - 4, t - 4); c.lineTo(mx, roofTop); c.lineTo(x1 + 4, t - 4); c.fill(); }
    else { const gg = c.createLinearGradient(x0, 0, x1, 0); gg.addColorStop(0, P.roofA); gg.addColorStop(1, P.roofB); c.beginPath(); c.moveTo(mx, roofTop); c.lineTo(x0 - 4, t - 4); c.lineTo(x1 + 4, t - 4); c.closePath(); c.fillStyle = gg; c.fill(); c.stroke(); }
    c.strokeStyle = OUTLINE; c.beginPath(); c.moveTo(mx, roofTop); c.lineTo(x0 - 4, t - 4); c.lineTo(x1 + 4, t - 4); c.closePath(); c.stroke();
  };
  drawTowerAt(18, 42, 50, 16);
  drawTowerAt(86, 110, 50, 16);
  c.fillStyle = P.face; c.fillRect(bl, bt, br - bl, B - bt);                                                         // центральный блок
  c.save(); c.beginPath(); c.rect(bl, bt, br - bl, B - bt); c.clip(); grain(c, S, S, r, 140);
  c.strokeStyle = 'rgba(0,0,0,0.3)'; c.lineWidth = 1; for (let y = bt + 8; y < B; y += 9) { c.beginPath(); c.moveTo(bl, y); c.lineTo(br, y); c.stroke(); }
  c.restore();
  c.strokeStyle = OUTLINE; c.lineWidth = 1.2; c.strokeRect(bl, bt, br - bl, B - bt);
  c.fillStyle = P.walk; c.fillRect(bl - 2, bt - 5, br - bl + 4, 6);
  for (let x = bl - 2; x < br + 2; x += 6) { c.fillStyle = P.light; c.fillRect(x, bt - 10, 4, 5); c.strokeStyle = OUTLINE; c.strokeRect(x, bt - 10, 4, 5); }
  const ax0 = cx - 13, ax1 = cx + 13, at = 86, archPath = () => { c.beginPath(); c.moveTo(ax0, B); c.lineTo(ax0, at); c.arc(cx, at, 13, Math.PI, 0); c.lineTo(ax1, B); c.closePath(); };
  c.save(); c.globalCompositeOperation = 'destination-out'; archPath(); c.fillStyle = '#000'; c.fill(); c.restore();      // сквозной проезд: под аркой видна дорога карты
  const ig = c.createLinearGradient(0, at - 13, 0, B); ig.addColorStop(0, 'rgba(6,7,9,0.92)'); ig.addColorStop(0.6, 'rgba(6,7,9,0.55)'); ig.addColorStop(1, 'rgba(6,7,9,0.22)');
  archPath(); c.fillStyle = ig; c.fill();
  if (level === 1) {                                                                                                  // деревянные створки распахнуты
    c.fillStyle = P.light; c.fillRect(ax0, at, 4, B - at); c.fillRect(ax1 - 4, at, 4, B - at);
    c.strokeStyle = P.dark; c.lineWidth = 1; for (let x = ax0 + 6; x < ax1 - 5; x += 4) { c.beginPath(); c.moveTo(x, at - 6); c.lineTo(x, at + 10); c.stroke(); }
  } else {                                                                                                            // опущенная решётка сверху
    c.save(); archPath(); c.clip(); c.strokeStyle = '#3b3b40'; c.lineWidth = 1.4;
    for (let x = ax0 + 3; x < ax1; x += 4.5) { c.beginPath(); c.moveTo(x, at - 14); c.lineTo(x, at + 16); c.stroke(); }
    for (let y = at - 6; y < at + 16; y += 6) { c.beginPath(); c.moveTo(ax0, y); c.lineTo(ax1, y); c.stroke(); }
    c.strokeStyle = '#8f96a0'; c.lineWidth = 1; c.beginPath(); c.moveTo(ax0, at + 16); c.lineTo(ax1, at + 16); c.stroke(); c.restore();
  }
  c.strokeStyle = OUTLINE; c.lineWidth = 1.2; c.beginPath(); c.moveTo(ax0, B); c.lineTo(ax0, at); c.arc(cx, at, 13, Math.PI, 0); c.lineTo(ax1, B); c.stroke();
  if (level === 1) {                                                                                                  // амбарная двускатная крыша
    const rg = c.createLinearGradient(30, 0, 98, 0); rg.addColorStop(0, P.roofA); rg.addColorStop(1, P.roofB);
    c.beginPath(); c.moveTo(cx, 22); c.lineTo(28, bt - 3); c.lineTo(100, bt - 3); c.closePath(); c.fillStyle = rg; c.fill();
    c.strokeStyle = 'rgba(40,25,10,0.5)'; c.lineWidth = 1; for (let y = 28; y < bt - 3; y += 5) { c.beginPath(); c.moveTo(cx - (y - 22) * 1.1, y); c.lineTo(cx + (y - 22) * 1.1, y); c.stroke(); }
    c.strokeStyle = OUTLINE; c.lineWidth = 1.2; c.beginPath(); c.moveTo(cx, 22); c.lineTo(28, bt - 3); c.lineTo(100, bt - 3); c.closePath(); c.stroke();
  } else {                                                                                                            // синяя крыша над проездом
    const hg = c.createLinearGradient(bl, 0, br, 0); hg.addColorStop(0, P.roofA); hg.addColorStop(1, P.roofB);
    c.beginPath(); c.moveTo(bl - 4, bt - 6); c.lineTo(cx - 18, 46); c.lineTo(cx + 18, 46); c.lineTo(br + 4, bt - 6); c.closePath(); c.fillStyle = hg; c.fill();
    c.strokeStyle = OUTLINE; c.lineWidth = 1.2; c.stroke();
  }
  return cv;
}

let DEF = null;
// все спрайты обороны: запекаются при первом обращении (нужен document), потом берутся из кеша
export function defenseSprites() {
  if (!DEF) {
    DEF = { face: {}, tower: {}, gate: {} };
    for (const lv of [1, 2, 3]) { DEF.face[lv] = bakeFace(lv); DEF.tower[lv] = bakeTower(lv); DEF.gate[lv] = bakeGate(lv); }
  }
  return DEF;
}

// пролёт стены в 2.5D: фасад (вертикальная плоскость с кладкой), верхняя площадка с зубцами, тень вправо-вниз
export function drawWallFace(ctx, x0, y0, x1, y1, H, T, level = 2) {
  const P = LV3[level] || LV3[2], face = defenseSprites().face[level] || defenseSprites().face[2];
  const dx = x1 - x0, dy = y1 - y0, L = Math.hypot(dx, dy) || 1, ux = dx / L, uy = dy / L;
  const sgn = ux > 0 ? -1 : 1, ox = -uy * T * sgn, oy = ux * T * sgn;               // дальний край верхней площадки смещён вверх по экрану
  const ctxSave = () => ctx.save();
  ctxSave(); ctx.lineJoin = 'round';
  const pat = ctx.createPattern(face, 'repeat');
  if (pat && pat.setTransform) pat.setTransform(new DOMMatrix([H / 64, 0, 0, H / 64, 0, 0]));
  ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(x1, y1); ctx.lineTo(x1, y1 - H); ctx.lineTo(x0, y0 - H); ctx.closePath();
  ctx.fillStyle = pat || P.face; ctx.fill();
  const sh = ctx.createLinearGradient(x0, 0, x1, 0); sh.addColorStop(0, 'rgba(255,255,255,0.10)'); sh.addColorStop(1, 'rgba(0,0,0,0.28)');
  ctx.fillStyle = sh; ctx.fill();                                                                              // свет слева, тень справа
  ctx.lineWidth = 1; ctx.strokeStyle = OUTLINE; ctx.stroke();
  ctx.beginPath(); ctx.moveTo(x0, y0 - H); ctx.lineTo(x1, y1 - H); ctx.lineTo(x1 + ox, y1 - H + oy); ctx.lineTo(x0 + ox, y0 - H + oy); ctx.closePath();
  ctx.fillStyle = P.walk; ctx.fill(); ctx.stroke();                                                            // верхняя площадка
  // зубцы и колья: равный шаг вдоль вектора стены, основание лежит на верхнем крае, высота отсчитывается строго вверх по экрану
  const bw = Math.max(1.6, T * 0.8), ch = Math.max(1.6, T * (level === 1 ? 1.5 : 1.0));
  const cnt = Math.max(1, Math.round(L / (bw * 1.9))), st = L / cnt;
  for (let k = 0; k < cnt; k++) {
    const d = st * k + (st - bw) / 2, ax = x0 + ux * d + ox, ay = y0 - H + uy * d + oy, bx = ax + ux * bw, by = ay + uy * bw;
    ctx.beginPath();
    if (level === 1) { ctx.moveTo(ax, ay); ctx.lineTo((ax + bx) / 2, (ay + by) / 2 - ch); ctx.lineTo(bx, by); }
    else { ctx.moveTo(ax, ay); ctx.lineTo(ax, ay - ch); ctx.lineTo(bx, by - ch); ctx.lineTo(bx, by); }
    ctx.closePath(); ctx.fillStyle = P.light; ctx.fill(); ctx.stroke();
  }
  ctx.restore();
}

// башня 2.5D: спрайт, основание по центру внизу в точке (x, y)
export function drawTower25(ctx, x, y, size, level = 2) {
  const img = defenseSprites().tower[level] || defenseSprites().tower[2];
  ctx.drawImage(img, x - size / 2, y - size * BASE_ROW / 128, size, size);
}
// ворота 2.5D: спрайт, основание по центру внизу в точке (x, y)
export function drawGate25(ctx, x, y, size, level = 2) {
  const img = defenseSprites().gate[level] || defenseSprites().gate[2];
  ctx.drawImage(img, x - size / 2, y - size * BASE_ROW / 128, size, size);
}
// синий флажок на шпиле башни уровня 3: колышется по синусу времени
export function drawFlag(ctx, x, y, size, t) {
  const top = y - size * BASE_ROW / 128 + size * 4 / 128, w = size * 0.16, h = size * 0.07;
  const wave = Math.sin(t * 4 + x * 0.05) * h;
  ctx.save(); ctx.strokeStyle = OUTLINE; ctx.lineWidth = 1;
  ctx.beginPath(); ctx.moveTo(x, top); ctx.lineTo(x, top + size * 0.08); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(x, top); ctx.lineTo(x + w, top + h * 0.5 + wave); ctx.lineTo(x, top + h); ctx.closePath();
  ctx.fillStyle = '#2b5cb0'; ctx.fill(); ctx.stroke();
  ctx.restore();
}
