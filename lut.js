// Таблицы Math.sin / Math.cos на 1024 значения: дешёвая замена тригонометрии в кадре (вода, ветер, блики).
// Погрешность не больше ~0.003 (шаг 2*pi/1024), на глаз незаметна. Аргумент в радианах, любой знак.
export const LUT_N = 1024;
const MASK = LUT_N - 1, K = LUT_N / (Math.PI * 2);
const SIN = new Float32Array(LUT_N), COS = new Float32Array(LUT_N);
for (let i = 0; i < LUT_N; i++) { SIN[i] = Math.sin(i / K); COS[i] = Math.cos(i / K); }

export const lsin = x => SIN[((x * K) | 0) & MASK];
export const lcos = x => COS[((x * K) | 0) & MASK];
// то же с линейной интерполяцией (плавные величины, где ступеньки таблицы были бы видны)
export const lsinI = x => {
  const f = x * K, i = Math.floor(f), u = f - i;
  return SIN[i & MASK] + (SIN[(i + 1) & MASK] - SIN[i & MASK]) * u;
};
