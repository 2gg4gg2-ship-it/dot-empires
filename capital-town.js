// Столица: средневековый город, вид сверху 90°, тёмные контуры #1c1d1f, тени вправо-вниз.
// Радиус 78 м. Рисуется ОДИН раз в offscreen-canvas (1 м = 4 px) и кэшируется по цвету и уровню страны;
// в кадре — один drawImage. Слои: основа и улицы, цитадель с четырьмя башнями, южная площадь, кварталы
// с домами и четырьмя производственными постройками, восьмиугольная стена с башнями и южными воротами.
const U = 4;                       // пикселей холста на 1 м
const R = 78;                      // радиус столицы, м
const D = R * 2;                   // диаметр, м
const OUT = '#1c1d1f';
const STONE = '#8c867c', STONE_HI = '#aaa397', PAVE = '#857d70', COBBLE = '#696256', SAND = '#cdbb93';
const GRASS = '#5d7a3a', BUSH = '#3e6b2e', WALLH = '#e9e1cc', TIMBER = '#4a3420', OAK = '#4a321c', WOOD_ROOF = '#6b4a24';
const ROOFS = ['#9c4434', '#b57a38', '#4c535c'];
const TENT = ['#c0392b', '#2e6fb0', '#e8b923'];
const WALL_R = 70, WALL_T = 7, TOW_R = 8, CIT = 21;    // стена 70 м, толщина 7 м, башни 8 м, цитадель 42 м
const cache = new Map();

const rnd = seed => { let s = seed >>> 0; return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296); };
const ol = (c, lw = 0.8) => { c.lineWidth = lw; c.strokeStyle = OUT; c.lineJoin = 'round'; c.stroke(); };
const shadowRect = (c, x, y, w, h) => { c.fillStyle = 'rgba(20,24,14,0.32)'; c.fillRect(x + 1.4, y + 1.8, w, h); };
const rect = (c, x, y, w, h, fill, lw = 0.8) => { c.beginPath(); c.rect(x, y, w, h); c.fillStyle = fill; c.fill(); ol(c, lw); };
const circ = (c, x, y, r, fill, lw = 0.8) => { c.beginPath(); c.arc(x, y, r, 0, Math.PI * 2); c.fillStyle = fill; c.fill(); ol(c, lw); };

// восьмиугольник: вершины под углами 22.5° + 45°·k, радиус rad, сдвиг (dx, dy)
function octagon(c, rad, dx = 0, dy = 0) {
  for (let k = 0; k < 8; k++) {
    const a = Math.PI / 8 + k * Math.PI / 4;
    const x = dx + Math.cos(a) * rad, y = dy + Math.sin(a) * rad;
    if (k) c.lineTo(x, y); else c.moveTo(x, y);
  }
  c.closePath();
}
const oct = i => { const a = Math.PI / 8 + i * Math.PI / 4; return [Math.cos(a) * WALL_R, Math.sin(a) * WALL_R]; };

// каменная стена: толстая лента с зубцами по верху
function wallLine(c, a, b, th) {
  c.beginPath(); c.moveTo(a[0], a[1]); c.lineTo(b[0], b[1]);
  c.lineWidth = th + 1.6; c.strokeStyle = OUT; c.stroke();
  c.lineWidth = th; c.strokeStyle = STONE; c.stroke();
  const L = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, ux = (b[0] - a[0]) / L, uy = (b[1] - a[1]) / L;
  c.fillStyle = STONE_HI;
  for (let t = 1.2; t < L; t += 3.2) c.fillRect(a[0] + ux * t - 0.8, a[1] + uy * t - 0.8, 1.6, 1.6);   // зубцы
}

// круглая башня с конусной крышей и шпилем
function tower(c, x, y, r, roof, flag) {
  c.beginPath(); c.arc(x + 1.2, y + 1.6, r, 0, Math.PI * 2); c.fillStyle = 'rgba(20,24,14,0.32)'; c.fill();
  circ(c, x, y, r, STONE, 1);
  circ(c, x, y, r * 0.72, roof, 0.8);
  c.beginPath(); c.arc(x - r * 0.22, y - r * 0.22, r * 0.28, 0, Math.PI * 2); c.fillStyle = 'rgba(255,255,255,0.18)'; c.fill();
  circ(c, x, y, r * 0.14, '#2b2d30', 0.6);
  if (flag) {                                                                        // флажок в цвет страны
    c.beginPath(); c.moveTo(x, y - r * 0.2); c.lineTo(x, y - r * 1.5); c.lineWidth = 0.7; c.strokeStyle = '#1b130c'; c.stroke();
    c.beginPath(); c.moveTo(x, y - r * 1.5); c.lineTo(x + r * 0.9, y - r * 1.3); c.lineTo(x, y - r * 1.1); c.closePath(); c.fillStyle = flag; c.fill(); ol(c, 0.5);
  }
}

// дом: вид сверху — крыша-коньковая, конёк, дымоход, белая кромка стены
function house(c, x, y, w, h, roof, r) {
  shadowRect(c, x, y, w, h);
  rect(c, x, y, w, h, roof, 0.7);
  const long = w >= h;
  c.beginPath();
  if (long) { c.moveTo(x + 1, y + h / 2); c.lineTo(x + w - 1, y + h / 2); } else { c.moveTo(x + w / 2, y + 1); c.lineTo(x + w / 2, y + h - 1); }
  c.lineWidth = 0.6; c.strokeStyle = 'rgba(30,20,10,0.6)'; c.stroke();
  c.fillStyle = WALLH; c.fillRect(x + 0.6, y + 0.6, w - 1.2, 0.9);                    // белая полоса стены
  if (r() < 0.6) rect(c, x + w - 3.2, y + 1.2, 1.8, 2.4, '#3a3a3c', 0.4);             // дымоход
  if (r() < 0.5) circ(c, x - 2, y + h + 1.6, 1.6, BUSH, 0.3);                       // кустик у двора
}

// цвет страны бывает массивом [r,g,b] или строкой; всегда приводим к CSS-строке
function toCss(c) {
  if (typeof c === 'string') return c;
  if (c && typeof c.length === 'number' && c.length >= 3) return 'rgb(' + (c[0] | 0) + ',' + (c[1] | 0) + ',' + (c[2] | 0) + ')';
  return '#b03a2e';
}

function build(colorIn) {
  const color = toCss(colorIn);
  const cv = document.createElement('canvas');
  cv.width = cv.height = D * U;
  const c = cv.getContext('2d');
  c.scale(U, U); c.translate(R, R);
  const r = rnd(String(color).split('').reduce((a, ch) => (a * 31 + ch.charCodeAt(0)) >>> 0, 7));
  // тень всей столицы и травяной край
  c.beginPath(); c.arc(0, 0, R, 0, Math.PI * 2); c.fillStyle = GRASS; c.fill();
  c.beginPath(); octagon(c, WALL_R + 2, 2.4, 3); c.fillStyle = 'rgba(20,24,14,0.35)'; c.fill();
  // мощёная основа в восьмиугольнике, брусчатка
  c.save(); c.beginPath(); octagon(c, WALL_R); c.fillStyle = PAVE; c.fill(); c.clip();
  for (let i = 0; i < 1100; i++) { const a = r() * Math.PI * 2, d = Math.sqrt(r()) * WALL_R; c.fillStyle = r() < 0.5 ? COBBLE : '#7a7264'; c.fillRect(Math.cos(a) * d, Math.sin(a) * d, 1.6, 1.1); }
  // радиальные улицы (север, юг, запад, восток) и кольцевая улица у цитадели
  c.fillStyle = COBBLE;
  c.fillRect(-3, -WALL_R, 6, WALL_R * 2); c.fillRect(-WALL_R, -3, WALL_R * 2, 6);
  c.beginPath(); c.arc(0, 0, 32, 0, Math.PI * 2); c.lineWidth = 4.5; c.strokeStyle = COBBLE; c.stroke();
  c.restore();

  // кварталы: дома по кольцу 36–66 м, вне улиц, площади и производственных участков
  const prod = [[-40, -40, 'forge'], [40, -40, 'barn'], [-42, 38, 'saw'], [42, 38, 'store']];
  const busy = (x, y, w, h) => Math.abs(x) < 4 + w / 2 || Math.abs(y) < 4 + h / 2 ||
    (Math.abs(x) < CIT + 5 && Math.abs(y) < CIT + 5) || (Math.abs(x) < 14 && y > 22 && y < 60) ||
    prod.some(([px, py]) => Math.abs(x - px) < 9 && Math.abs(y - py) < 8);
  const houses = [];
  for (let tries = 0; houses.length < 20 && tries < 900; tries++) {
    const a = r() * Math.PI * 2, d = 36 + r() * 30;
    const w = [10, 12, 14][Math.floor(r() * 3)], h = [8, 9, 10][Math.floor(r() * 3)];
    const x = Math.cos(a) * d - w / 2, y = Math.sin(a) * d - h / 2;
    if (Math.hypot(x + w / 2, y + h / 2) > WALL_R - 8 || busy(x + w / 2, y + h / 2, w, h)) continue;
    if (houses.some(o => x < o.x + o.w + 2 && x + w > o.x - 2 && y < o.y + o.h + 2 && y + h > o.y - 2)) continue;
    houses.push({ x, y, w, h });
  }
  for (const b of houses) house(c, b.x, b.y, b.w, b.h, ROOFS[Math.floor(r() * ROOFS.length)], r);

  // четыре производственные постройки в кварталах
  // 1) кузница: каменная печь с трубой и красным отблеском горна, наковальня
  { const x = -40 - 6, y = -40 - 5; shadowRect(c, x, y, 12, 10); rect(c, x, y, 12, 10, STONE, 0.8);
    rect(c, x + 8.5, y - 4, 2.4, 5, '#4b4a48', 0.5); circ(c, x + 3, y + 5, 1.6, '#d9542b', 0.4); rect(c, x + 6, y + 6, 3, 2, '#2b2d30', 0.4); }
  // 2) ферма: амбар с соломенной крышей и грядки
  { const x = 40 - 7, y = -40 - 5; shadowRect(c, x, y, 14, 10); rect(c, x, y, 14, 10, '#c9a84a', 0.8);
    c.beginPath(); c.moveTo(x + 1, y + 5); c.lineTo(x + 13, y + 5); c.lineWidth = 0.5; c.strokeStyle = 'rgba(80,60,20,0.6)'; c.stroke();
    for (let i = 0; i < 3; i++) rect(c, x - 9, y + i * 3.5, 6, 2.6, '#5e8a3a', 0.4); }
  // 3) лесопилка: открытый навес и штабель брёвен
  { const x = -42 - 7, y = 38 - 5; shadowRect(c, x, y, 14, 10); rect(c, x, y, 14, 10, '#4c535c', 0.8);
    for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) circ(c, x + 3 + i * 4, y + 3 + j * 3.2, 1.4, '#8b5a2e', 0.4); }
  // 4) склад: бочки и тюки
  { const x = 42 - 6, y = 38 - 5; shadowRect(c, x, y, 12, 10); rect(c, x, y, 12, 10, '#4c535c', 0.8);
    circ(c, x + 3, y + 3, 1.6, '#8b5a2e', 0.4); circ(c, x + 8, y + 3, 1.6, '#8b5a2e', 0.4); rect(c, x + 2, y + 6, 4, 3, '#b08a4a', 0.4); }

  // южная рыночная площадь между цитаделью и южными воротами: колодец, 6 полосатых палаток, повозки
  circ(c, 0, 40, 3.6, STONE_HI, 0.9); circ(c, 0, 40, 2.2, '#2a4a5a', 0.6);
  c.fillStyle = STONE; c.fillRect(-1.6, 36.2, 3.2, 0.9); c.fillRect(-1.6, 42.9, 3.2, 0.9);          // ворот колодца
  const tents = [[-22, 30], [-22, 46], [22, 30], [22, 46], [-9, 54], [9, 54]];
  tents.forEach(([tx, ty], i) => {
    shadowRect(c, tx - 4, ty - 3, 8, 6);
    for (let s = 0; s < 4; s++) { c.fillStyle = s % 2 ? '#f4f1e8' : TENT[i % 3]; c.fillRect(tx - 4 + s * 2, ty - 3, 2, 6); }
    c.beginPath(); c.rect(tx - 4, ty - 3, 8, 6); c.lineWidth = 0.6; c.strokeStyle = OUT; c.stroke();
    c.fillStyle = 'rgba(255,255,255,0.22)'; c.fillRect(tx - 4, ty - 3, 8, 1);
  });
  for (const [cx, cy] of [[-14, 40], [14, 40]]) {                                             // повозки
    rect(c, cx - 3, cy - 2, 6, 4, '#7a5530', 0.6); circ(c, cx - 3, cy + 2.4, 1, '#2b2d30', 0.3); circ(c, cx + 3, cy + 2.4, 1, '#2b2d30', 0.3);
  }

  // цитадель 42×42 м: зубчатая стена, внутренний двор с колодцем, парадный вход на юге
  shadowRect(c, -CIT, -CIT, CIT * 2, CIT * 2);
  rect(c, -CIT, -CIT, CIT * 2, CIT * 2, STONE, 1.2);
  rect(c, -12, -12, 24, 24, SAND, 0.8);
  rect(c, -9, -9, 5, 4, '#7a5530', 0.5); rect(c, 4, 4, 5, 5, '#7a5530', 0.5);                  // амбары во дворе
  circ(c, 0, 0, 2.6, '#5d6168', 0.6); circ(c, 0, 0, 1.3, '#2a4a5a', 0.4);                     // колодец
  for (const [a, b] of [[[-CIT, -CIT], [CIT, -CIT]], [[CIT, -CIT], [CIT, CIT]], [[CIT, CIT], [-CIT, CIT]], [[-CIT, CIT], [-CIT, -CIT]]]) wallLine(c, a, b, 2.4);
  c.fillStyle = '#3b2a18'; c.fillRect(-4, CIT - 2.4, 8, 4.8);                                  // парадный проём
  c.fillStyle = STONE_HI; c.fillRect(-5, CIT + 2.4, 10, 1.8); c.fillRect(-4, CIT + 4.2, 8, 1.4);  // ступени
  c.fillStyle = color; c.fillRect(-2, CIT + 6.2, 4, 8); ol(c, 0.5);                           // знамя страны
  for (const [sx, sy] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) tower(c, sx * CIT, sy * CIT, TOW_R, '#4c535c', color);

  // восьмиугольная городская стена 70 м, башни по углам, южные ворота
  for (let i = 0; i < 8; i++) wallLine(c, oct(i), oct((i + 1) % 8), WALL_T);
  for (let i = 0; i < 8; i++) { const [x, y] = oct(i); tower(c, x, y, TOW_R, WOOD_ROOF, color); }
  const gy = WALL_R * Math.cos(Math.PI / 8);                                                   // апофема: центр южной грани
  c.fillStyle = PAVE; c.fillRect(-5, gy - 4.5, 10, 9);                                        // проём
  c.fillStyle = '#3b2a18'; c.fillRect(-4, gy - 3.4, 8, 6.8);
  rect(c, -4.5, gy - 3.4, 4, 6.8, OAK, 0.6); rect(c, 0.5, gy - 3.4, 4, 6.8, OAK, 0.6);       // дубовые створки
  c.fillStyle = STONE_HI; c.fillRect(-6.5, gy - 5.2, 13, 1.6);                              // надвратная перемычка
  for (const sx of [-9, 9]) { rect(c, sx - 3.4, gy - 3.6, 6.8, 7.2, STONE, 0.9); }           // башни ворот
  c.beginPath(); c.moveTo(-9, gy - 5); c.lineTo(-9, gy - 9); c.moveTo(9, gy - 5); c.lineTo(9, gy - 9); c.lineWidth = 0.6; c.strokeStyle = OUT; c.stroke();
  c.fillStyle = color; c.fillRect(-10.4, gy - 9.6, 2.6, 1.8); c.fillRect(7.8, gy - 9.6, 2.6, 1.8);   // два флажка у ворот
  return cv;
}

// Столица на экране: один drawImage из кэша. Вызывается вместо спрайта замка для capital.
export function drawCapitalSprite(ctx, cam, dpr, x, y, color) {
  // цвет страны приходит массивом RGB [r, g, b]; в CSS и в ключ кэша — строкой
  const css = toCss(color);
  let cv = cache.get(css);
  if (!cv) { cv = build(css); cache.set(css, cv); }
  const s = cam.scale, size = D * s;
  const sx = (x - cam.x) * s + cam.viewW / 2, sy = (y - cam.y) * s + cam.viewH / 2;
  if (sx < -size || sy < -size || sx > cam.viewW + size || sy > cam.viewH + size) return;
  ctx.drawImage(cv, sx - size / 2, sy - size / 2, size, size);
}
export const CAPITAL_RADIUS = R;
