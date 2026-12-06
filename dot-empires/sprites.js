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
