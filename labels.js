// Названия стран и плашки уровня замка в экранных координатах: стоят прямо над замком, при отдалении компактнее
// и никогда не наезжают друг на друга.
import { castleSizePx, CASTLE_TOP, CASTLE_BOTTOM } from './city.js?v=410';
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

export const labelSize = zoom => clamp(10 + 3.2 * Math.log2(Math.max(zoom, 0.25) * 2), 9, 18);   // px на экране

// раскладка: игрок и крупные страны первыми. Пробуем: над замком с плашкой, под замком с плашкой,
// над замком без плашки, под замком без плашки. Если места нет совсем, подпись прячется (до приближения).
export function layoutLabels(cam, st, measure, levels = null) {
  const size = labelSize(cam.scale), compact = cam.scale < 0.6;
  const lands = new Array(st.countries.length).fill(0);
  for (const o of st.owner) if (o >= 0) lands[o]++;
  const order = [...st.countries].filter(c => !c.out).sort((a, b) => b.player - a.player || lands[b.id] - lands[a.id]);
  const boxes = [];
  const hit = b => boxes.some(q => b[0] < q[2] && b[2] > q[0] && b[1] < q[3] && b[3] > q[1]);
  const out = [];
  for (const c of order) {
    const x = (c.x - cam.x) * cam.scale + cam.viewW / 2;
    const y = (c.y - cam.y) * cam.scale + cam.viewH / 2;
    const S = castleSizePx(cam, (levels && levels[c.id]) || 1);
    const font = compact && !c.player ? size - 1 : size;
    const pf = compact ? 8 : clamp(font - 3, 9, 12), ph = pf + 5;
    const lv = levels ? levels[c.id] : 0;
    const nameW = measure(c.name, font) + 6, plateW = lv ? measure('Ур. ' + lv, pf) + 10 : 0;
    const make = (above, plate) => {
      const h = font + 2 + (plate ? ph + 2 : 0), w = Math.max(nameW, plate ? plateW : 0);
      // offsetY: над самой высокой точкой замка (штандарт) с зазором; при отдалении зазор не меньше 3 px
      const top = above ? y - S * CASTLE_TOP - Math.max(3, S * 0.03) - h : y + S * CASTLE_BOTTOM + 3;
      return { box: [x - w / 2, top, x + w / 2, top + h], ny: top + font / 2 + 1, py: plate ? top + font + 3 + ph / 2 : null };
    };
    const tries = [];
    if (lv && (!compact || c.player)) tries.push(make(true, true), make(false, true));
    tries.push(make(true, false), make(false, false));
    let p = tries.find(t => !hit(t.box));
    if (!p && c.player) p = tries[0];
    if (!p) continue;
    boxes.push(p.box);
    out.push({ c, x, y, font, pf, ph, plateW, lv, ...p });
  }
  return out;
}

export function drawLabels(ctx, cam, dpr, st, levels = null) {
  const font = f => `700 ${f}px system-ui, sans-serif`;
  ctx.save();
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const list = layoutLabels(cam, st, (t, f) => { ctx.font = font(f); return ctx.measureText(t).width; }, levels);
  for (const l of list.reverse()) {                    // игрок рисуется последним, то есть сверху
    ctx.font = font(l.font);
    ctx.lineJoin = 'round';
    ctx.lineWidth = 3;
    ctx.strokeStyle = '#0a0c12';
    ctx.strokeText(l.c.name, l.x, l.ny);
    ctx.fillStyle = '#ffffff';
    ctx.fillText(l.c.name, l.x, l.ny);
    if (l.py === null) continue;
    ctx.beginPath();
    if (ctx.roundRect) ctx.roundRect(l.x - l.plateW / 2, l.py - l.ph / 2, l.plateW, l.ph, l.ph / 2); else ctx.rect(l.x - l.plateW / 2, l.py - l.ph / 2, l.plateW, l.ph);
    ctx.fillStyle = 'rgba(20,26,20,.88)'; ctx.fill(); ctx.lineWidth = 1.2; ctx.strokeStyle = '#e8c970'; ctx.stroke();
    ctx.font = font(l.pf); ctx.fillStyle = '#fff3c4'; ctx.fillText('Ур. ' + l.lv, l.x, l.py + 0.5);
  }
  ctx.restore();
}
