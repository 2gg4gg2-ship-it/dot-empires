// Атлас мелких природных объектов: 3 вариации куста и 4 вариации угловатого валуна/камня в трёх размерах.
// Всё запекается ОДИН раз при запуске (векторами, теми же функциями, что рисовали раньше), а в плитки штампуется
// одним ctx.drawImage(atlas, sx, sy, sw, sh, dx, dy, dw, dh) вместо десятка вызовов arc/lineTo/fill на объект.
// Деревья (4 палитры лиственных + хвойные, три слоя на ветер) живут в своём атласе в map.js и рисуются на GPU.
import { drawRockVector, rockHook } from './mountains.js?v=350';
import { seeded } from './texture.js?v=350';

const TAU = Math.PI * 2;
const BAKE = 1.5;                       // атлас запечён в 1.5 раза чётче, чем штамп на плитке: при уменьшении картинка сглаживается
const HALF = 2.0;                       // половина ячейки в долях опорного радиуса: объект вместе с тенью помещается с запасом
const BUSH_REF = 9, BUSH_VARIANTS = 3;
const ROCK_REF = [1.4, 3.2, 7.5], ROCK_VARIANTS = 4;   // галька, малый камень, крупный камень/валун (опорные радиусы)

function ell(ctx, x, y, rx, ry, rot = 0) { ctx.beginPath(); ctx.ellipse(x, y, rx, ry, rot, 0, TAU); }

// тот же куст, что рисовался прямо на плитке (три тёмных слоя листвы на 4 лопастях и мягкая тень)
function drawBushVector(ctx, x, y, r, dr) {
  ctx.fillStyle = 'rgba(20,28,8,0.28)'; ell(ctx, x + r * 0.5, y + r * 0.6, r * 1.3, r * 0.8, 0.5); ctx.fill();
  for (let i = 0; i < 4; i++) {
    const bx = x + (dr() - 0.5) * r * 1.3, by = y + (dr() - 0.5) * r, br = r * (0.55 + dr() * 0.25);
    ctx.fillStyle = '#1c2f18'; ctx.beginPath(); ctx.arc(bx + 1, by + 1.5, br, 0, TAU); ctx.fill();
    ctx.fillStyle = '#2e4524'; ctx.beginPath(); ctx.arc(bx, by, br * 0.9, 0, TAU); ctx.fill();
    ctx.fillStyle = '#4a6034'; ctx.beginPath(); ctx.arc(bx - br * 0.3, by - br * 0.3, br * 0.4, 0, TAU); ctx.fill();
  }
}

const cache = new Map();

// res — пикселей плитки на единицу мира (2 или 1)
export function getDecorAtlas(res) {
  let A = cache.get(res);
  if (A) return A;
  const k = res * BAKE, cells = [];                        // k — пикселей атласа на единицу мира
  const cellPx = ref => Math.ceil(HALF * 2 * ref * k);
  const add = (kind, ref, variant, w) => cells.push({ kind, ref, variant, w, x: 0, y: 0 });
  for (let v = 0; v < BUSH_VARIANTS; v++) add('bush', BUSH_REF, v, cellPx(BUSH_REF));
  for (let t = ROCK_REF.length - 1; t >= 0; t--) for (let v = 0; v < ROCK_VARIANTS; v++) add('rock' + t, ROCK_REF[t], v, cellPx(ROCK_REF[t]));
  // «полки»: ячейки одной высоты в одну строку, ширина атласа 1024
  let x = 0, y = 0, rowH = 0, W = 1024;
  for (const c of cells) {
    if (x + c.w > W) { x = 0; y += rowH; rowH = 0; }
    c.x = x; c.y = y; x += c.w; rowH = Math.max(rowH, c.w);
  }
  const H = y + rowH;
  const canvas = document.createElement('canvas');
  canvas.width = W; canvas.height = H;
  const g = canvas.getContext('2d');
  for (const c of cells) {
    g.save();
    g.translate(c.x + c.w / 2, c.y + c.w / 2);
    g.scale(k, k);
    if (c.kind === 'bush') drawBushVector(g, 0, 0, c.ref, seeded(9100 + c.variant * 31));
    else drawRockVector(g, 0, 0, c.ref, seeded(7700 + c.variant * 53 + c.ref * 7));
    g.restore();
  }
  const find = (kind, v) => cells.find(c => c.kind === kind && c.variant === v);
  const bush = [], rock = [[], [], []];
  for (let v = 0; v < BUSH_VARIANTS; v++) bush.push(find('bush', v));
  for (let t = 0; t < ROCK_REF.length; t++) for (let v = 0; v < ROCK_VARIANTS; v++) rock[t].push(find('rock' + t, v));
  A = { canvas, bush, rock, k, res };
  cache.set(res, A);
  return A;
}

let current = null;

// включает атлас для всех камней мира (drawRock в mountains.js) и возвращает штамп куста
export function installDecorAtlas(res) {
  const A = current = getDecorAtlas(res);
  const draw = (ctx, c, x, y, size) => {
    if (ctx.imageSmoothingQuality !== 'medium') { ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = 'medium'; }
    ctx.drawImage(A.canvas, c.x, c.y, c.w, c.w, x - size / 2, y - size / 2, size, size);
  };
  rockHook.stamp = (ctx, x, y, r, rnd) => {
    const n = 6 + ((rnd() * 3) | 0), rot = rnd();            // столько же чисел из rnd, сколько тратит векторный камень
    for (let i = 0; i < n; i++) rnd();
    const t = r < 2.1 ? 0 : r < 4.9 ? 1 : 2, c = A.rock[t][Math.min(ROCK_VARIANTS - 1, (rot * ROCK_VARIANTS) | 0)];
    draw(ctx, c, x, y, (c.w / A.k) * (r / ROCK_REF[t]));
  };
  return {
    // куст радиуса br (до масштаба scale): 12 чисел из dr, как у векторного куста
    stampBush(ctx, x, y, br, dr, scale) {
      const v = dr();
      for (let i = 0; i < 11; i++) dr();
      const c = A.bush[Math.min(BUSH_VARIANTS - 1, (v * BUSH_VARIANTS) | 0)];
      draw(ctx, c, x, y, (c.w / A.k) * (br / BUSH_REF) * scale);
    },
  };
}
export const decorAtlas = () => current;
