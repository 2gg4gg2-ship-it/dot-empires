// Названия стран и значки столиц в экранных координатах: размер ограничен при любом зуме, всё остаётся чётким.
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

export const labelSize = zoom => clamp(15 * zoom, 11, 22);   // px на экране

function tower(ctx, x, y, s, line) {                          // s — высота значка
  const w = s * 1.15, top = y - s / 2;
  ctx.lineJoin = 'miter';
  ctx.lineWidth = line;
  ctx.strokeStyle = '#0a0c12';
  ctx.fillStyle = '#c4cad3';
  ctx.beginPath();
  ctx.moveTo(x - w / 2, y + s / 2);
  ctx.lineTo(x - w / 2, top);
  for (let k = 0; k < 5; k++) {                               // зубцы
    const a = x - w / 2 + (w / 5) * k, h = k % 2 ? top + s * 0.25 : top;
    ctx.lineTo(a, h);
    ctx.lineTo(a + w / 5, h);
  }
  ctx.lineTo(x + w / 2, y + s / 2);
  ctx.closePath();
  ctx.stroke();
  ctx.fill();
  ctx.fillStyle = '#4a515c';
  ctx.fillRect(x - s * 0.13, y + s * 0.08, s * 0.26, s * 0.42);
}

// раскладка: игрок и крупные страны первыми; при отдалении наезжающее имя уходит под значок или бледнеет
export function layoutLabels(cam, st, measure) {
  const size = labelSize(cam.scale), icon = size * 0.95;
  const far = clamp((0.55 - cam.scale) / 0.3, 0, 1);          // 0 при zoom >= 0.55
  const lands = new Array(st.countries.length).fill(0);
  for (const o of st.owner) if (o >= 0) lands[o]++;
  const order = [...st.countries].sort((a, b) => b.player - a.player || lands[b.id] - lands[a.id]);
  const boxes = [];
  const hit = b => boxes.some(q => b[0] < q[2] && b[2] > q[0] && b[1] < q[3] && b[3] > q[1]);
  return order.map((c, rank) => {
    const x = (c.x - cam.x) * cam.scale + cam.viewW / 2;
    const y = (c.y - cam.y) * cam.scale + cam.viewH / 2;
    const small = !c.player && rank >= Math.ceil(order.length / 2);
    const font = small ? Math.max(10, size - far) : size;
    const half = measure(c.name, font) / 2 + 3;
    const box = ny => [x - half, ny - font * 0.6, x + half, ny + font * 0.6];
    // у игрока значок — замок на карте, он растёт вместе с картой
    const lift = c.player ? Math.max(icon, 52 * cam.scale) : icon * 0.6;
    let ny = y - lift - font * 0.55, alpha = small ? 1 - 0.25 * far : 1;
    if (hit(box(ny))) {
      const below = y + lift + font * 0.7;
      if (!hit(box(below))) ny = below;
      else alpha = 1 - 0.65 * Math.max(far, 0.5);
    }
    boxes.push(box(ny));
    return { c, x, y, ny, font, icon, alpha };
  });
}

export function drawLabels(ctx, cam, dpr, st, levels = null) {
  const font = f => `700 ${f}px system-ui, sans-serif`;
  ctx.save();
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const list = layoutLabels(cam, st, (t, f) => { ctx.font = font(f); return ctx.measureText(t).width; });
  for (const l of list) if (!l.c.player) tower(ctx, l.x, l.y, l.icon, 3);
  if (levels) for (const l of list) { // значок уровня замка рядом с городом
    const lv = levels[l.c.id]; if (!lv) continue;
    const px = l.x + (l.c.player ? Math.max(l.icon, 52 * cam.scale) * 0.95 : l.icon * 0.85) + 12, py = l.y;
    ctx.font = font(11); const w = ctx.measureText('Ур.' + lv).width + 10;
    ctx.globalAlpha = l.alpha;
    ctx.beginPath(); ctx.roundRect ? ctx.roundRect(px - w / 2, py - 9, w, 18, 9) : ctx.rect(px - w / 2, py - 9, w, 18);
    ctx.fillStyle = 'rgba(20,26,20,.88)'; ctx.fill(); ctx.lineWidth = 1.6; ctx.strokeStyle = '#e8c970'; ctx.stroke();
    ctx.fillStyle = '#fff3c4'; ctx.fillText('Ур.' + lv, px, py + 1);
  }
  for (const l of list.reverse()) {
    ctx.globalAlpha = l.alpha;
    ctx.font = font(l.font);
    ctx.lineJoin = 'round';
    ctx.lineWidth = 3;
    ctx.strokeStyle = '#0a0c12';
    ctx.strokeText(l.c.name, l.x, l.ny);
    ctx.fillStyle = '#ffffff';
    ctx.fillText(l.c.name, l.x, l.ny);
  }
  ctx.restore();
}
