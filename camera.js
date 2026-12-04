// Камера: масштаб и позиция карты. Экран в CSS-пикселях, мир в пикселях карты.

const MAX_SCALE = 2.5;

export function createCamera(worldW, worldH) {
  const cam = { x: worldW / 2, y: worldH / 2, scale: 1, viewW: 1, viewH: 1 };

  // минимальный масштаб: видна вся карта целиком
  const minScale = () => Math.min(cam.viewW / worldW, cam.viewH / worldH);

  // если вся ось карты помещается на экране, карта центрируется по ней
  function clampAxis(c, view, world, scale) {
    const half = view / (2 * scale);
    if (2 * half >= world) return world / 2;
    return Math.min(world - half, Math.max(half, c));
  }

  function clamp() {
    cam.scale = Math.min(MAX_SCALE, Math.max(minScale(), cam.scale));
    cam.x = clampAxis(cam.x, cam.viewW, worldW, cam.scale);
    cam.y = clampAxis(cam.y, cam.viewH, worldH, cam.scale);
  }

  cam.setView = (w, h) => {
    cam.viewW = w;
    cam.viewH = h;
    clamp();
  };

  cam.fit = () => {
    cam.scale = minScale();
    clamp();
  };

  // наводка на точку мира с заданным масштабом (бой, ТД)
  cam.focus = (wx, wy, scale) => {
    cam.scale = scale;
    clamp();
    cam.x = wx;
    cam.y = wy;
    clamp();
  };

  cam.pan = (dx, dy) => {
    cam.x -= dx / cam.scale;
    cam.y -= dy / cam.scale;
    clamp();
  };

  // зум в точку экрана (sx, sy): эта точка карты остаётся под пальцем или курсором
  cam.zoomAt = (sx, sy, factor) => {
    const wx = cam.x + (sx - cam.viewW / 2) / cam.scale;
    const wy = cam.y + (sy - cam.viewH / 2) / cam.scale;
    cam.scale *= factor;
    clamp();
    cam.x = wx - (sx - cam.viewW / 2) / cam.scale;
    cam.y = wy - (sy - cam.viewH / 2) / cam.scale;
    clamp();
  };

  return cam;
}
