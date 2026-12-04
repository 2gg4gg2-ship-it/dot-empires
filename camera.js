// Камера: масштаб и позиция карты. Экран в CSS-пикселях, мир в пикселях карты.

const MAX_SCALE = 2.5;

export function createCamera(worldW, worldH) {
  const cam = { x: worldW / 2, y: worldH / 2, scale: 1, viewW: 1, viewH: 1 };

  // минимальный масштаб: мир полностью закрывает экран, краёв не видно
  const minScale = () => Math.max(cam.viewW / worldW, cam.viewH / worldH);

  function clamp() {
    cam.scale = Math.min(MAX_SCALE, Math.max(minScale(), cam.scale));
    const hw = cam.viewW / (2 * cam.scale);
    const hh = cam.viewH / (2 * cam.scale);
    cam.x = Math.min(worldW - hw, Math.max(hw, cam.x));
    cam.y = Math.min(worldH - hh, Math.max(hh, cam.y));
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
