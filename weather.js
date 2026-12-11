// Динамическая погода: смена каждые 8–14 игровых дней, плавное появление эффекта на карте
// и модификаторы боя (дальность, скорость, обзор). Без DOM: отрисовка рисуется на переданном холсте.
export const WEATHER_NAME = { clear: 'Ясно', rain: 'Дождь', fog: 'Туман' };
export const WEATHER_ICON = { clear: '☀', rain: '☂', fog: '☁' };
export const SHOOTERS = new Set(['archer', 'crossbowman', 'sniper', 'artillery']);
// веса погоды по сезону: весна, лето, осень, зима (осенью чаще дождь и туман, летом больше ясных дней)
const SEASON_WEIGHT = [
  [['clear', 0.40], ['rain', 0.35], ['fog', 0.25]],
  [['clear', 0.60], ['rain', 0.20], ['fog', 0.20]],
  [['clear', 0.25], ['rain', 0.45], ['fog', 0.30]],
  [['clear', 0.35], ['rain', 0.25], ['fog', 0.40]],
];
const CHANGE = [8, 14];                  // дней между сменами погоды
const FADE = 0.6;                        // скорость появления эффекта (доля в секунду): ≈2 с

function rngOf(seed) {
  let a = seed >>> 0;
  return () => { a = (a * 1664525 + 1013904223) >>> 0; return a / 4294967296; };
}

// состояние погоды хранится в мире: создаётся при первом обращении
export function weatherOf(W) {
  if (!W.weather) {
    const rnd = rngOf((W.nextSquad || 1) * 7919 + 13);
    W.weather = { kind: 'clear', days: CHANGE[0] + rnd() * (CHANGE[1] - CHANGE[0]), rnd, fx: { rain: 0, fog: 0 } };
  }
  return W.weather;
}

// прошло days игровых дней; возвращает новый вид погоды, если она сменилась, иначе null
export function tickWeather(W, days, season = 0) {
  const wx = weatherOf(W);
  wx.days -= days;
  if (wx.days > 0) return null;
  wx.days = CHANGE[0] + wx.rnd() * (CHANGE[1] - CHANGE[0]);
  const r = wx.rnd();
  let acc = 0, next = 'clear';
  for (const [k, w] of SEASON_WEIGHT[season & 3]) { acc += w; if (r < acc) { next = k; break; } }
  if (next === wx.kind) return null;
  wx.kind = next;
  return next;
}

// плавность: эффект растёт и гаснет за ≈2 секунды, а не скачком
export function stepWeatherFx(W, dt) {
  const wx = weatherOf(W), k = Math.min(1, dt * FADE);
  wx.fx.rain += ((wx.kind === 'rain' ? 1 : 0) - wx.fx.rain) * k;
  wx.fx.fog += ((wx.kind === 'fog' ? 1 : 0) - wx.fx.fog) * k;
}

// модификаторы боя
export const shooterReach = (kind, type) => (kind === 'fog' && SHOOTERS.has(type) ? 0.6 : kind === 'rain' && type === 'archer' ? 0.65 : 1);
export const strikeWeather = (kind, type) => (kind === 'rain' && type === 'archer' ? 0.65 : 1);
export const speedWeather = (kind, type) => (kind === 'rain' && type === 'cavalry' ? 0.8 : 1);
export const detectMult = kind => (kind === 'fog' ? 0.6 : 1);

// эффект на карте: туманная дымка и косые капли дождя; w, h — размеры холста в пикселях устройства
export function drawWeather(ctx, W, t, w, h, dpr) {
  const wx = weatherOf(W);
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  if (wx.fx.fog > 0.01) {
    ctx.fillStyle = `rgba(206,214,218,${(0.36 * wx.fx.fog).toFixed(3)})`;
    ctx.fillRect(0, 0, w, h);
  }
  if (wx.fx.rain > 0.01) {
    const L = 16 * dpr;
    ctx.strokeStyle = `rgba(200,220,235,${(0.45 * wx.fx.rain).toFixed(3)})`;
    ctx.lineWidth = Math.max(1, dpr);
    ctx.beginPath();
    for (let i = 0; i < 140; i++) {
      const x = (i * 97.3 + t * 60 * dpr) % w, y = (i * 61.7 + t * 520 * dpr) % h;
      ctx.moveTo(x, y); ctx.lineTo(x - L * 0.22, y + L);
    }
    ctx.stroke();
  }
}
