// Отрисовка зданий и отрядов поверх общей карты (холст fx, экранные координаты).
// Спрайты зданий (2.5D, с двором и тенью) берутся из buildings.js и кэшируются; анимации (лопасти, дым, огонь, флаги)
// рисуются только у крупных зданий в кадре и только при приближении (LOD). Плашек с уровнем на карте нет:
// уровень показывает окошко здания (main.js).
import { KINDS } from './buildings.js?v=430';
import { COLORS } from './strategy.js?v=430';
import { TYPES, count } from './world.js?v=430';
import { drawMuddyGround, grimGrade, applyWeatheringAndMoss, featherEllipse, edgeDressing } from './texture.js?v=430';

import { BUILD_W as BUILD_WIDTH } from './scale.js?v=430';
export const BUILD_W = BUILD_WIDTH;   // сторона спрайта здания в мировых единицах: 85 * BUILDING_SCALE (0.6) = 51
const MIN_PX = 8;              // при отдалении здание не мельче этого
const SPR = 320;               // логическая сторона спрайта
const TIERS = [48, 96, 192, 384, 512];   // спрайт перерисовывается векторами под размер на экране
const tierOf = px => TIERS.find(t => t >= px) || TIERS[TIERS.length - 1];
const ANIM_PX = 18;            // анимации и лопасти — когда здание на экране не меньше этого
const cache = new Map();
const shCache = new Map();
// мягкая тень: силуэт спрайта, размытый, rgba(0,0,0,0.35); рисуется со сдвигом вправо-вниз
function shadowOf(kind, lv) {
  const key = kind + lv; let cv = shCache.get(key);
  if (!cv) {
    const src = sprite(kind, lv, 192);
    cv = document.createElement('canvas'); cv.width = cv.height = 192;
    const q = cv.getContext('2d');
    q.filter = 'blur(2px)'; q.drawImage(src, 0, 0); q.filter = 'none';
    q.globalCompositeOperation = 'source-in'; q.fillStyle = 'rgba(0,0,0,0.35)'; q.fillRect(0, 0, 192, 192);
    shCache.set(key, cv);
  }
  return cv;
}

function sprite(kind, lv, px) {
  const size = tierOf(px), key = kind + lv + ':' + size;
  let cv = cache.get(key);
  if (!cv) {
    const R = KINDS[kind].R, k = size / (R * 2);
    cv = document.createElement('canvas');
    cv.width = cv.height = size;
    const c = cv.getContext('2d');
    c.scale(k, k); c.translate(R, R);
    featherEllipse(c, 0, 14, 92, 64, q => drawMuddyGround(q, 0, 14, 92, 64, kind.length * 5 + lv));   // разбитая площадка с мягким краем
    edgeDressing(c, 0, 14, 92, 64, kind.length * 9 + lv);          // трава, кочки и камни по кромке
    KINDS[kind].draw(c, lv);
    c.setTransform(1, 0, 0, 1, 0, 0);
    grimGrade(c, size, size, kind.length + lv);                     // тёмная десатурированная суровая гамма
    c.setTransform(size / SPR, 0, 0, size / SPR, 0, 0);
    applyWeatheringAndMoss(c, SPR, SPR, kind.length * 3 + lv);      // потёки, мох, шум
    cache.set(key, cv);
  }
  return cv;
}

const lift = v => Math.round(v + (255 - v) * 0.42);      // приглушённые цвета стран на тёмной карте для точек и колец чуть светлее
const rgb = (o, a = 1) => `rgba(${COLORS[o % COLORS.length].map(lift).join(',')},${a})`;
export const sizePx = cam => Math.max(MIN_PX, BUILD_W * cam.scale);

export function drawBuildings(ctx, cam, dpr, econs, selected, t, flash) {
  const S = sizePx(cam), half = S / 2, k0 = S / 200;
  ctx.save();
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  const list = [];
  for (const e of econs) for (const b of e.buildings) {
    const sx = (b.x - cam.x) * cam.scale + cam.viewW / 2, sy = (b.y - cam.y) * cam.scale + cam.viewH / 2;
    if (sx < -S || sy < -S || sx > cam.viewW + S || sy > cam.viewH + S) continue;   // отсечение по экрану
    list.push({ b, sx, sy });
  }
  list.sort((a, c) => a.sy - c.sy);
  let anims = 0;
  for (const { b, sx, sy } of list) {
    ctx.drawImage(shadowOf(b.kind, b.lv), sx - half + S * 0.05, sy - half + S * 0.06, S, S);
    ctx.drawImage(sprite(b.kind, b.lv, S * dpr), sx - half, sy - half, S, S);
    if (S >= ANIM_PX && anims < 40) {
      anims++;
      ctx.save();
      ctx.translate(sx, sy); ctx.scale(k0, k0);
      KINDS[b.kind].anim(ctx, b.lv, t, rgb(b.owner));
      ctx.restore();
    }
    if (selected && selected.id === b.id && selected.kind === b.kind && selected.owner === b.owner) {
      ctx.save();
      ctx.setLineDash([8, 6]); ctx.lineDashOffset = -t * 24; ctx.lineWidth = 2;
      ctx.strokeStyle = '#4aa8ff'; ctx.shadowColor = '#4aa8ff'; ctx.shadowBlur = 10;
      ctx.beginPath(); ctx.ellipse(sx, sy + 6 * k0, 100 * k0, 68 * k0, 0, 0, 6.3); ctx.stroke();
      ctx.restore();
    }
  }
  if (flash) {   // вспышка на только что построенном месте
    const a = Math.max(0, 1 - (t - flash.t) * 1.6);
    if (a > 0) {
      const sx = (flash.x - cam.x) * cam.scale + cam.viewW / 2, sy = (flash.y - cam.y) * cam.scale + cam.viewH / 2;
      ctx.strokeStyle = `rgba(255,236,150,${a})`; ctx.lineWidth = 3;
      ctx.beginPath(); ctx.arc(sx, sy, Math.max(14, half) * (0.4 + (1 - a) * 0.8), 0, 6.3); ctx.stroke();
    }
  }
  ctx.restore();
}

// ---------- отряды ----------

function pill(ctx, x, y, text, color, font = 11) {
  ctx.font = `800 ${font}px system-ui, sans-serif`;
  const w = ctx.measureText(text).width + 10;
  ctx.beginPath();
  ctx.roundRect(x - w / 2, y - 8, w, 16, 8);
  ctx.fillStyle = 'rgba(20,26,20,.9)'; ctx.fill();
  ctx.lineWidth = 1.5; ctx.strokeStyle = color; ctx.stroke();
  ctx.fillStyle = '#fff3c4'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText(text, x, y + 0.5);
}

function dotAt(ctx, x, y, r, col) {
  ctx.fillStyle = 'rgba(0,0,0,.28)';
  ctx.beginPath(); ctx.arc(x + r * 0.3, y + r * 0.45, r, 0, 6.3); ctx.fill();
  ctx.fillStyle = col;
  ctx.beginPath(); ctx.arc(x, y, r, 0, 6.3); ctx.fill();
  ctx.lineWidth = Math.max(1, r * 0.22); ctx.strokeStyle = 'rgba(12,16,10,.85)'; ctx.stroke();
  ctx.fillStyle = 'rgba(255,255,255,.55)';
  ctx.beginPath(); ctx.arc(x - r * 0.3, y - r * 0.32, r * 0.32, 0, 6.3); ctx.fill();
}

const dotPx = (type, cam) => Math.max(1.5, Math.min(11, TYPES[type].dot * cam.scale * 0.28));   // радиус точки на экране
const badgeK = cam => Math.max(0.6, Math.min(1, 0.55 + cam.scale * 0.2));                       // значок над отрядом
export const squadRadiusPx = (s, cam) => Math.max(8, Math.sqrt(count(s)) * dotPx(s.type, cam) * 1.5);

export function drawSquads(ctx, cam, dpr, W, sel, sprites, t) {
  ctx.save();
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  const list = [...W.squads].sort((a, b) => a.y - b.y);
  for (const s of list) {
    const n = count(s);
    const sx = (s.x - cam.x) * cam.scale + cam.viewW / 2, sy = (s.y - cam.y) * cam.scale + cam.viewH / 2;
    if (sx < -80 || sy < -80 || sx > cam.viewW + 80 || sy > cam.viewH + 80) continue;
    const r = dotPx(s.type, cam);
    const gap = r * 2.5, per = Math.max(1, Math.round(Math.sqrt(n * 1.4)));
    const rows = Math.ceil(n / per), cs = Math.cos(s.face), sn = Math.sin(s.face);
    const col = rgb(s.owner), mine = s.owner === 0;
    const isSel = sel.has(s.id);
    if (isSel) {
      const rad = squadRadiusPx(s, cam) + 6;
      ctx.lineWidth = 5; ctx.strokeStyle = 'rgba(30,20,0,.75)';
      ctx.beginPath(); ctx.arc(sx, sy, rad, 0, 6.3); ctx.stroke();
      ctx.lineWidth = 3; ctx.strokeStyle = '#ffd45a';
      ctx.beginPath(); ctx.arc(sx, sy, rad, 0, 6.3); ctx.stroke();
      if (s.dest) {
        const dx = (s.dest.x - cam.x) * cam.scale + cam.viewW / 2, dy = (s.dest.y - cam.y) * cam.scale + cam.viewH / 2;
        ctx.save();
        ctx.setLineDash([9, 8]); ctx.lineDashOffset = -t * 22; ctx.lineCap = 'round'; ctx.lineWidth = 2.5; ctx.strokeStyle = 'rgba(255,230,130,.95)';
        ctx.beginPath(); ctx.moveTo(sx, sy);
        for (let k = s.pi; k < s.path.length; k++) ctx.lineTo((s.path[k][0] - cam.x) * cam.scale + cam.viewW / 2, (s.path[k][1] - cam.y) * cam.scale + cam.viewH / 2);
        ctx.stroke(); ctx.setLineDash([]);
        ctx.beginPath(); ctx.arc(dx, dy, 6, 0, 6.3); ctx.stroke();
        ctx.restore();
      }
    }
    for (let i = 0; i < n; i++) {                                           // строй точек, повёрнутый по ходу
      const row = Math.floor(i / per), col2 = i % per, inRow = row === rows - 1 ? n - row * per : per;
      const lx = -(row - (rows - 1) / 2) * gap * 0.9, ly = (col2 - (inRow - 1) / 2) * gap + (row % 2 ? gap * 0.2 : 0);
      const jig = s.fight ? Math.sin(t * 14 + i * 1.7) * 1.1 : 0;
      dotAt(ctx, sx + lx * cs - ly * sn + jig, sy + lx * sn + ly * cs + jig * 0.6, r, col);
    }
    if (s.fight) {                                                          // искры боя
      ctx.fillStyle = `rgba(255,${180 + Math.sin(t * 20) * 50 | 0},60,.85)`;
      const ex = sx + Math.cos(s.face) * (r * 5 + 6), ey = sy + Math.sin(s.face) * (r * 5 + 6);
      ctx.beginPath(); ctx.arc(ex, ey, 3 + Math.abs(Math.sin(t * 17)) * 3, 0, 6.3); ctx.fill();
    }
    const top = sy - squadRadiusPx(s, cam) - 4;                             // плашка: значок рода войск и число точек
    const icon = sprites.icon(s.type, mine ? 0 : 1), bk = badgeK(cam);
    ctx.save(); ctx.translate(sx, top); ctx.scale(bk, bk); ctx.translate(-sx, -top);
    ctx.drawImage(icon, sx - 17, top - 26, 34, 25.5);
    ctx.lineWidth = 2; ctx.strokeStyle = col;
    ctx.beginPath(); ctx.roundRect(sx - 17, top - 26, 34, 25.5, 6); ctx.stroke();
    pill(ctx, sx + 20, top - 7, String(n), col, 10);
    ctx.restore();
    if (s.hp < s.maxHp) {
      const f = s.hp / s.maxHp, w = 34;
      ctx.fillStyle = 'rgba(8,10,6,.75)'; ctx.fillRect(sx - w / 2, top + 1, w, 4);
      ctx.fillStyle = f > 0.5 ? '#5fd35f' : f > 0.25 ? '#f0c443' : '#e5484d'; ctx.fillRect(sx - w / 2 + 0.5, top + 1.5, (w - 1) * f, 3);
    }
  }
  ctx.restore();
}

export function squadAtScreen(W, cam, sx, sy, owner = -1) {
  let best = null, bd = Infinity;
  for (const s of W.squads) {
    if (owner >= 0 && s.owner !== owner) continue;
    const px = (s.x - cam.x) * cam.scale + cam.viewW / 2, py = (s.y - cam.y) * cam.scale + cam.viewH / 2;
    const d = Math.hypot(px - sx, py - sy);
    if (d < squadRadiusPx(s, cam) + 10 && d < bd) { bd = d; best = s; }
  }
  return best;
}

export function buildingAtScreen(econs, cam, sx, sy) {
  const R = Math.max(24, sizePx(cam) * 0.55);       // палец: не меньше 24 px и вся площадь увеличенного здания; из соседних берётся ближайшее
  let best = null, bd = Infinity;
  for (const e of econs) for (const b of e.buildings) {
    const d = Math.hypot((b.x - cam.x) * cam.scale + cam.viewW / 2 - sx, (b.y - cam.y) * cam.scale + cam.viewH / 2 - sy);
    if (d < R && d < bd) { bd = d; best = b; }
  }
  return best && { b: best, score: bd / R };
}
