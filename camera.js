// Камера: масштаб и позиция карты. Экран в CSS-пикселях, мир в пикселях карты.
// minScale считается под экран: весь мир помещается между верхней и нижней панелями (insets).

export const MAX_SCALE = 5;

export function createCamera(worldW, worldH) {
  const cam = { x: worldW / 2, y: worldH / 2, scale: 1, viewW: 1, viewH: 1, top: 0, bottom: 0 };

  const minScale = () => Math.min(cam.viewW / worldW, Math.max(1, cam.viewH - cam.top - cam.bottom) / worldH);

  // карта меньше экрана — она может сдвигаться, оставаясь целиком в кадре; больше — экран не уходит за край мира
  function clampAxis(c, view, world, scale) {
    const half = view / (2 * scale);
    return Math.min(Math.max(half, world - half), Math.max(Math.min(half, world - half), c));
  }

  function clamp() {
    cam.scale = Math.min(MAX_SCALE, Math.max(minScale(), cam.scale));
    cam.x = clampAxis(cam.x, cam.viewW, worldW, cam.scale);
    cam.y = clampAxis(cam.y, cam.viewH, worldH, cam.scale);
  }

  cam.setView = (w, h) => { cam.viewW = w; cam.viewH = h; clamp(); };
  // высота верхней и нижней панелей интерфейса, px
  cam.setInsets = (top, bottom) => { cam.top = top; cam.bottom = bottom; clamp(); };

  // весь мир целиком, по центру свободной области между панелями
  cam.fit = () => {
    cam.scale = minScale();
    cam.x = worldW / 2;
    cam.y = worldH / 2 - (cam.top - cam.bottom) / 2 / cam.scale;
    clamp();
  };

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
