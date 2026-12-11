// Отрисовка карты через WebGL. Мир 8192x8192 делится на плитки; видеопамять защищена LRU-кэшем:
//  — общий вид мира (overview, 2048 px) запекается один раз и рисуется при zoom < LOD_ZOOM;
//  — при zoom >= LOD_ZOOM рисуются только видимые плитки (отсечение по камере), остальные освобождаются из кэша.
// Плитка = текстура 1024x1024 (запечённые земля, море и деревья); 2D-холст плитки живёт только на время запекания.
// Всё динамическое (флаги, лопасти, дым, подписи) рисуется на холсте fx.
import { borderWidth } from './overlay.js?v=400';
import { SpatialGrid } from './spatial.js?v=400';
import { drawFortStatic, drawFortLive, drawFortRuins, drawWallRun, drawWallTower, drawGateTop, drawWallRubble, wallShadow, WALL_W, GATE_HALF } from './fortart.js?v=400';
import { COLORS } from './strategy.js?v=400';
import { maxHpOf } from './economy.js?v=400';
import { ROAD_W } from './scale.js?v=400';

export const LOD_ZOOM = 0.35;     // ниже: только общий вид, границы, столицы и подписи
const MAX_DETAIL_TILES = 64;      // больше видимых плиток (огромный экран при малом зуме) — снова общий вид: защита видеопамяти
export const MAX_TILES = 18;      // максимум запечённых плиток в видеопамяти (16–20)

const HEAD = `
#ifdef GL_FRAGMENT_PRECISION_HIGH
precision highp float;
#else
precision mediump float;
#endif
`;
const OCEAN = `
float hash(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
float vnoise(vec2 p) {
  vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  vec2 k = mod(i, 289.0);
  return mix(mix(hash(k), hash(k + vec2(1.0, 0.0)), f.x), mix(hash(k + vec2(0.0, 1.0)), hash(k + vec2(1.0, 1.0)), f.x), f.y);
}
float ripple(vec2 w, vec2 cell, float seed, float px) {
  vec2 id = floor(w / cell), k = mod(id, 289.0) + seed;
  float h1 = hash(k), h2 = hash(k + 17.3), h3 = hash(k + 41.7), h4 = hash(k + 73.1);
  vec2 p = w - id * cell - cell * vec2(0.28 + h1 * 0.44, 0.25 + h2 * 0.5);
  float len = cell.x * (0.1 + 0.14 * h3);
  float arc = (1.0 - smoothstep(0.2, 0.45 + px, abs(p.y - p.x * p.x * 0.035 + sin(p.x * 0.5) * 0.5))) * (1.0 - smoothstep(len * 0.4, len, abs(p.x)));
  return arc * (0.35 + 0.65 * h4) * step(0.3, hash(k + 5.9));
}
vec3 waves(vec3 c, vec2 w, float px) {
  c *= 0.9 + 0.13 * vnoise(w / 70.0) + 0.07 * vnoise(w / 19.0 + 7.0);
  float fine = clamp(1.6 - px, 0.0, 1.0);
  float r = ripple(w, vec2(26.0, 13.0), 0.0, px) * 0.2 * fine + ripple(w + 31.0, vec2(64.0, 34.0), 99.0, px) * 0.13;
  return mix(c, vec3(0.5, 0.68, 0.72), r);
}
const vec3 DEEP = vec3(0.063, 0.176, 0.251);
`;
const SEA_VS = `
attribute vec2 aPos;
uniform vec2 uCam, uView; uniform float uScale;
varying vec2 vW;
void main() {
  gl_Position = vec4(aPos, 0.0, 1.0);
  vW = uCam + vec2(aPos.x, -aPos.y) * uView * 0.5 / uScale;
}`;
const SEA_FS = HEAD + OCEAN + `
uniform float uScale;
varying vec2 vW;
void main() { gl_FragColor = vec4(waves(DEEP, vW, 1.0 / uScale), 1.0); }`;
const BAKE_VS = `
attribute vec2 aPos;
uniform vec4 uRect;
varying vec2 vW, vUv;
void main() {
  gl_Position = vec4(aPos, 0.0, 1.0);
  vUv = aPos * 0.5 + 0.5;
  vW = uRect.xy + vUv * uRect.zw;
}`;
const BAKE_FS = HEAD + OCEAN + `
uniform sampler2D uBase, uSea;
uniform vec2 uWorld; uniform float uScale, uN;
varying vec2 vW, vUv;
void main() {
  vec2 uv = vW / uWorld;
  vec2 suv = (clamp(uv, 0.0, 1.0) * (uN - 1.0) + 0.5) / uN;
  float d = texture2D(uSea, suv).r * 255.0 - 128.0;
  float px = 1.0 / uScale;
  vec3 land = texture2D(uBase, vUv).rgb;
  float w = d + sin(vW.x * 0.045 + vW.y * 0.021) * 1.6 + sin(vW.y * 0.057 - vW.x * 0.017) * 1.3;
  float deep = w + (vnoise(vW / 37.0) - 0.5) * 18.0 * smoothstep(4.0, 30.0, d);
  vec3 sea = mix(vec3(0.29, 0.52, 0.51), vec3(0.176, 0.416, 0.471), smoothstep(3.0, 16.0, deep));
  sea = mix(sea, vec3(0.114, 0.306, 0.373), smoothstep(14.0, 36.0, deep));
  sea = mix(sea, vec3(0.078, 0.22, 0.31), smoothstep(36.0, 68.0, deep));
  sea = mix(sea, DEEP, smoothstep(68.0, 112.0, deep));
  sea = waves(sea, vW, px);
  float edge = min(min(vW.x, vW.y), min(uWorld.x - vW.x, uWorld.y - vW.y));
  sea = mix(waves(DEEP, vW, px), sea, smoothstep(0.0, 70.0, edge));
  land = mix(land, vec3(0.25, 0.21, 0.145), smoothstep(-5.0, -0.5, w) * 0.7);
  float soft = 0.45 + px * 0.5;
  vec3 col = mix(land, sea, smoothstep(-soft, soft, w));
  float broken = 0.55 + 0.45 * vnoise(vW / 6.0);
  float foam = 1.0 - smoothstep(0.35, 0.65 + soft, abs(w - 0.9));
  col = mix(col, vec3(0.73, 0.83, 0.81), foam * 0.75 * broken);
  float w2 = 1.0 - smoothstep(0.2, 0.4 + soft, abs(w - 5.5 - 1.5 * sin(vW.x * 0.09 + vW.y * 0.07)));
  col = mix(col, vec3(0.62, 0.77, 0.76), w2 * 0.35 * smoothstep(0.35, 0.65, vnoise(vW / 13.0)));
  float w3 = 1.0 - smoothstep(0.2, 0.4 + soft, abs(w - 12.0 - 2.0 * sin(vW.y * 0.08 - vW.x * 0.05)));
  col = mix(col, vec3(0.5, 0.69, 0.71), w3 * 0.2 * smoothstep(0.45, 0.75, vnoise(vW / 17.0 + 3.0)));
  gl_FragColor = vec4(col, 1.0);
}`;
const CHUNK_VS = `
attribute vec2 aPos;
uniform vec4 uRect;
uniform vec2 uCam, uView, uWorld; uniform float uScale;
varying vec2 vUv, vWorld;
void main() {
  vUv = aPos * 0.5 + 0.5;
  vec2 p = uRect.xy + vUv * uRect.zw;
  vec2 ndc = (p - uCam) * uScale / uView * 2.0;
  gl_Position = vec4(ndc.x, -ndc.y, 0.0, 1.0);
  vWorld = p / uWorld;
}`;
const CHUNK_FS = HEAD + OCEAN + `
uniform sampler2D uTex, uFill, uMask, uSea;
uniform float uN, uPx;
uniform vec2 uSize;
varying vec2 vUv, vWorld;
void main() {
  vec3 c = texture2D(uTex, vUv).rgb;
  float d = texture2D(uSea, (vWorld * (uN - 1.0) + 0.5) / uN).r * 255.0 - 128.0;
  vec2 w = vWorld * uSize;
  float edge = min(min(w.x, w.y), min(uSize.x - w.x, uSize.y - w.y));
  float open = max(smoothstep(100.0, 120.0, d), (1.0 - smoothstep(0.0, 70.0, edge)) * smoothstep(1.0, 40.0, d));
  if (open > 0.0) c = mix(c, waves(DEEP, w, uPx), open);
  float land = (1.0 - smoothstep(-1.0, 1.0, d)) * (1.0 - texture2D(uMask, vWorld).a);
  vec4 f = texture2D(uFill, vWorld) * land;
  gl_FragColor = vec4(c * (1.0 - f.a) + f.rgb, 1.0);
}`;
const SPR_VS = `
attribute vec2 aPos, aTex, aAnchor;
attribute float aK;
uniform vec2 uCam, uView, uWorld; uniform float uScale, uFlip, uSway;
uniform vec3 uPh;                 // фазы времени: 0.8t, 2.4t, 1.9t (по модулю 2pi)
varying vec2 vTex, vUv;
void main() {
  float gust = 0.65 + 0.35 * sin(uPh.x + aAnchor.x * 0.0015);
  float swayX = sin(uPh.y + aAnchor.x * 0.012 + aAnchor.y * 0.008) * 2.2 * gust;
  float swayY = cos(uPh.z + aAnchor.x * 0.009 + aAnchor.y * 0.011) * 1.1 * gust;
  vec2 p = aPos + vec2(swayX, swayY) * aK * uSway;
  vec2 ndc = (p - uCam) * uScale / uView * 2.0;
  gl_Position = vec4(ndc.x, ndc.y * uFlip, 0.0, 1.0);
  vTex = aTex; vUv = p / uWorld;
}`;
const LAYER_FS = HEAD + `
uniform sampler2D uTex, uFill;
varying vec2 vUv, vWorld;
void main() {
  vec4 c = texture2D(uTex, vUv);
  vec4 f = texture2D(uFill, vWorld) * 2.0;
  c.rgb = c.rgb * (1.0 - f.a * 0.5) + f.rgb * 0.5 * c.a;
  gl_FragColor = c;
}`;
const SPR_FS = HEAD + `
uniform sampler2D uTex, uFill;
uniform float uTint;
varying vec2 vTex, vUv;
void main() {
  vec4 c = texture2D(uTex, vTex);
  vec4 f = texture2D(uFill, vUv) * uTint;
  c.rgb = c.rgb * (1.0 - f.a * 0.5) + f.rgb * 0.5 * c.a;
  gl_FragColor = c;
}`;
const LINE_VS = `
attribute vec2 aPos, aDir;
uniform vec2 uCam, uView, uWorld; uniform float uScale, uW;
varying vec2 vUv;
void main() {
  vec2 p = aPos + aDir * uW * 0.5;
  vec2 ndc = (p - uCam) * uScale / uView * 2.0;
  gl_Position = vec4(ndc.x, -ndc.y, 0.0, 1.0);
  vUv = p / uWorld;
}`;
const LINE_FS = HEAD + `
uniform sampler2D uSea, uMask;
uniform float uN;
varying vec2 vUv;
void main() {
  float d = texture2D(uSea, (vUv * (uN - 1.0) + 0.5) / uN).r * 255.0 - 128.0;
  if (d > -1.0 || texture2D(uMask, vUv).a > 0.5) discard;
  gl_FragColor = vec4(0.071, 0.063, 0.055, 1.0);
}`;

const TILE = 256;                 // клетка деревьев = ячейка SpatialGrid (8192 / 256 = 32), совпадает с границами плиток 512
const WIND_ZOOM = 0.45;           // от этого масштаба деревья живые (ветер); ниже — статичный слой плитки
const NONE = Object.freeze([]);

// LRU: Map хранит порядок использования (старые первыми). Выбрасывает самые давние плитки, кроме keep.
export function evictLru(map, cap, keep, onEvict) {
  if (map.size <= cap) return NONE;                        // обычный кадр: ничего не создаём
  const out = [];
  for (const k of map.keys()) {
    if (map.size <= cap) break;
    if (keep.has(k)) continue;
    const v = map.get(k);
    out.push(k);
    map.delete(k);
    onEvict(k, v);
  }
  return out;
}

function program(gl, vs, fs, attrs, unis) {
  const prog = gl.createProgram();
  for (const [type, src] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]]) {
    const sh = gl.createShader(type);
    gl.shaderSource(sh, src);
    gl.compileShader(sh);
    if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(sh));
    gl.attachShader(prog, sh);
  }
  attrs.forEach((a, i) => gl.bindAttribLocation(prog, i, a));
  gl.linkProgram(prog);
  if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(prog));
  const u = {};
  for (const n of unis) u[n] = gl.getUniformLocation(prog, n);
  return { prog, u };
}

const QUAD = [0, 0, 1, 0, 0, 1, 0, 1, 1, 0, 1, 1];        // два треугольника единичного квадрата
const AT = 160 / 1024;                                     // ячейка атласа деревьев в долях текстуры
const SH_C = Math.cos(0.62), SH_S = Math.sin(0.62);        // поворот тени дерева
const P2 = Math.PI * 2;

// tilePx — сторона текстуры плитки (степень двойки: 1024 или 512), ovPx — общий вид (2048 или 1024)
export function createRenderer(canvas, worldW, worldH, tilePx, ovPx = 2048) {
  // глубина и трафарет не нужны: меньше памяти и трафика у мобильного GPU
  const gl = canvas.getContext('webgl', { alpha: false, antialias: false, depth: false, stencil: false, powerPreference: 'high-performance' });
  if (!gl) throw new Error('WebGL недоступен');
  const bakeP = program(gl, BAKE_VS, BAKE_FS, ['aPos'], ['uRect', 'uScale', 'uWorld', 'uN', 'uBase', 'uSea']);
  const seaP = program(gl, SEA_VS, SEA_FS, ['aPos'], ['uCam', 'uScale', 'uView']);
  const chunkP = program(gl, CHUNK_VS, CHUNK_FS, ['aPos'], ['uRect', 'uCam', 'uScale', 'uView', 'uWorld', 'uN', 'uPx', 'uSize', 'uTex', 'uFill', 'uMask', 'uSea']);
  const sprP = program(gl, SPR_VS, SPR_FS, ['aPos', 'aTex', 'aAnchor', 'aK'], ['uCam', 'uScale', 'uView', 'uWorld', 'uFlip', 'uTex', 'uFill', 'uTint', 'uSway', 'uPh']);
  const layerP = program(gl, CHUNK_VS, LAYER_FS, ['aPos'], ['uRect', 'uCam', 'uScale', 'uView', 'uWorld', 'uTex', 'uFill']);
  const lineP = program(gl, LINE_VS, LINE_FS, ['aPos', 'aDir'], ['uCam', 'uScale', 'uView', 'uWorld', 'uW', 'uN', 'uSea', 'uMask']);
  let lines = null, lineCount = 0;
  const buffer = data => {
    const b = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, b);
    gl.bufferData(gl.ARRAY_BUFFER, data instanceof Float32Array ? data : new Float32Array(data), gl.STATIC_DRAW);
    return b;
  };
  const screen = buffer([-1, -1, 1, -1, -1, 1, -1, 1, 1, -1, 1, 1]);
  const makeTex = () => {
    const t = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, t);
    for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR],
      [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
    return t;
  };
  const tex = { ground: makeTex(), mask: makeTex(), fill: makeTex(), sea: makeTex(), atlas: makeTex() };
  const upload = (t, src, premul) => {
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, premul);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, src);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
  };
  const bind = (unit, t, loc) => { gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D, t); gl.uniform1i(loc, unit); };
  // раскладка атрибутов: до двух пар (размер, смещение) из буфера со строкой stride (во float); массивы не создаются
  const attribs = (b, n0, o0, n1, o1, stride) => {
    gl.bindBuffer(gl.ARRAY_BUFFER, b);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, n0, gl.FLOAT, false, stride * 4, o0 * 4);
    if (n1) { gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, n1, gl.FLOAT, false, stride * 4, o1 * 4); } else gl.disableVertexAttribArray(1);
  };
  const camera = (u, cam) => {
    gl.uniform2f(u.uCam, cam.x, cam.y);
    gl.uniform1f(u.uScale, cam.scale);
    gl.uniform2f(u.uView, cam.viewW, cam.viewH);
    gl.uniform2f(u.uWorld, worldW, worldH);
  };

  let seaN = 2, shadowCell = 0, grid = null;
  const baked = new Map();              // плитка -> { x, y, size, tex, fbo }; порядок = LRU
  const treeSets = new Map();           // плитка -> клетки деревьев (чёткий слой вблизи)
  let ov = null;                        // общий вид мира
  const stats = { chunks: 0, drawn: 0, bakes: 0, evicted: 0 };

  // ---- буферы, которые живут всё время: в кадре ничего не создаётся ----
  const cols = Math.ceil(worldW / TILE), rows = Math.ceil(worldH / TILE);
  const treeGrid = new SpatialGrid(worldW, worldH, TILE, 256);   // клетки деревьев по ячейкам 256x256
  let treeGridDirty = true;
  const visBuf = [], readyBuf = [], cellBuf = [], bakeBuf = [], keepSet = new Set();
  const cnt = new Int32Array(cols * rows), slots = new Array(cols * rows).fill(null);
  const bakeCam = { x: 0, y: 0, scale: 1, viewW: 1, viewH: 1 };
  let nVis = 0;

  const cellOf = t => Math.min(rows - 1, Math.max(0, (t.y / TILE) | 0)) * cols + Math.min(cols - 1, Math.max(0, (t.x / TILE) | 0));
  function putQuad(a, o, cell, cx, cy, hx, hy, c, s, ax, ay, k) {
    const u0 = (cell % 6 + 0.005) * AT, v0 = (((cell / 6) | 0) + 0.005) * AT, du = 0.99 * AT;
    for (let q = 0; q < 12; q += 2) {
      const A = QUAD[q], B = QUAD[q + 1], x = (A * 2 - 1) * hx, y = (B * 2 - 1) * hy;
      a[o] = cx + x * c - y * s; a[o + 1] = cy + x * s + y * c; a[o + 2] = u0 + A * du; a[o + 3] = v0 + B * du;
      a[o + 4] = ax; a[o + 5] = ay; a[o + 6] = k;
      o += 7;
    }
    return o;
  }
  // деревья (уже отсортированы по y) -> буферы по клеткам 256x256, сразу в типизированные массивы: ни push, ни промежуточных копий
  function cellsFrom(list) {
    const n = list.length;
    cnt.fill(0);
    for (let i = 0; i < n; i++) cnt[cellOf(list[i])]++;
    const cells = [];
    for (let k = 0; k < cnt.length; k++) {
      if (!cnt[k]) continue;
      const c = { key: k, x: (k % cols) * TILE, y: ((k / cols) | 0) * TILE, crownA: new Float32Array(cnt[k] * 126), shadeA: new Float32Array(cnt[k] * 42), co: 0, so: 0, crown: null, shade: null, count: cnt[k] * 18, scount: cnt[k] * 6 };
      slots[k] = c; cells.push(c);
    }
    for (let i = 0; i < n; i++) {
      const t = list[i], c = slots[cellOf(t)], half = t.r * 1.05 * 80 / 58;
      for (let l = 0; l < 3; l++) c.co = putQuad(c.crownA, c.co, t.k * 3 + l, t.x, t.y, half, half, 1, 0, t.x, t.y, l * 0.5);   // ствол 0, середина 50%, верх 100%
      c.so = putQuad(c.shadeA, c.so, shadowCell, t.x + t.r, t.y + t.r * 0.85, t.r * 2.1, t.r * 1.15, SH_C, SH_S, t.x, t.y, 0);
    }
    for (const c of cells) { c.crown = buffer(c.crownA); c.shade = buffer(c.shadeA); c.crownA = c.shadeA = null; slots[c.key] = null; }
    return cells;
  }
  const freeCells = cells => { for (const c of cells) { gl.deleteBuffer(c.crown); gl.deleteBuffer(c.shade); } };
  function rebuildTreeGrid() {
    treeGrid.clear();
    for (const cells of treeSets.values()) for (let i = 0; i < cells.length; i++) treeGrid.insert(cells[i], cells[i].x + TILE / 2, cells[i].y + TILE / 2);
    treeGridDirty = false;
  }

  const treeAttribs = b => {
    gl.bindBuffer(gl.ARRAY_BUFFER, b);
    gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 28, 0);
    gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 2, gl.FLOAT, false, 28, 8);
    gl.enableVertexAttribArray(2); gl.vertexAttribPointer(2, 2, gl.FLOAT, false, 28, 16);
    gl.enableVertexAttribArray(3); gl.vertexAttribPointer(3, 1, gl.FLOAT, false, 28, 24);
  };
  // деревья: сначала все тени, потом все кроны; sway=1 — качаются, 0 — статично (запекание). list[0..n) — клетки в порядке сверху вниз
  function drawTreeCells(cam, flip, tint, list, n, sway, time) {
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    gl.useProgram(sprP.prog);
    camera(sprP.u, cam);
    gl.uniform1f(sprP.u.uFlip, flip);
    gl.uniform1f(sprP.u.uSway, sway ? 1 : 0);
    gl.uniform3f(sprP.u.uPh, (time * 0.8) % P2, (time * 2.4) % P2, (time * 1.9) % P2);
    bind(0, tex.atlas, sprP.u.uTex);
    bind(2, tex.fill, sprP.u.uFill);
    gl.uniform1f(sprP.u.uTint, 0);
    for (let i = 0; i < n; i++) { const c = list[i]; treeAttribs(c.shade); gl.drawArrays(gl.TRIANGLES, 0, c.scount); }
    gl.uniform1f(sprP.u.uTint, tint);
    for (let i = 0; i < n; i++) { const c = list[i]; treeAttribs(c.crown); gl.drawArrays(gl.TRIANGLES, 0, c.count); }
    gl.disableVertexAttribArray(2); gl.disableVertexAttribArray(3);
    gl.disable(gl.BLEND);
  }

  function target(px, rect) {
    const t = makeTex();
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, px, px, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    const fbo = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t, 0);
    return { x: rect.x, y: rect.y, size: rect.size, tex: t, fbo };
  }
  // земля + море (+ деревья) в текстуру b
  function bakeInto(b, px, canvas) {
    upload(tex.ground, canvas, false);
    gl.bindFramebuffer(gl.FRAMEBUFFER, b.fbo);
    gl.viewport(0, 0, px, px);
    gl.disable(gl.BLEND);
    gl.useProgram(bakeP.prog);
    gl.uniform4f(bakeP.u.uRect, b.x, b.y, b.size, b.size);
    gl.uniform2f(bakeP.u.uWorld, worldW, worldH);
    gl.uniform1f(bakeP.u.uScale, px / b.size);
    gl.uniform1f(bakeP.u.uN, seaN);
    bind(0, tex.ground, bakeP.u.uBase); bind(3, tex.sea, bakeP.u.uSea);
    attribs(screen, 2, 0, 0, 0, 2);
    gl.drawArrays(gl.TRIANGLES, 0, 6);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, b.tex);
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    stats.bakes++;
  }
  function release(t, b) {
    gl.deleteTexture(b.tex); gl.deleteFramebuffer(b.fbo);
    if (b.trees) { gl.deleteTexture(b.trees.tex); gl.deleteFramebuffer(b.trees.fbo); }
    const s = treeSets.get(t);
    if (s) { freeCells(s); treeSets.delete(t); treeGridDirty = true; }
  }

  // плитки, попадающие в кадр, -> visBuf; возвращает их число (массив переиспользуется, в кадре ничего не создаётся)
  function fillVisible(cam) {
    nVis = 0;
    if (grid) {
      const hw = cam.viewW / 2 / cam.scale, hh = cam.viewH / 2 / cam.scale;
      const { side, span, tiles } = grid;
      const i0 = Math.max(0, Math.floor((cam.x - hw) / span)), i1 = Math.min(side - 1, Math.floor((cam.x + hw) / span));
      const j0 = Math.max(0, Math.floor((cam.y - hh) / span)), j1 = Math.min(side - 1, Math.floor((cam.y + hh) / span));
      for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) visBuf[nVis++] = tiles[j * side + i];
    }
    if (visBuf.length !== nVis) visBuf.length = nVis;
    return nVis;
  }
  const isDetail = (cam, n) => cam.scale >= LOD_ZOOM && n <= MAX_DETAIL_TILES;

  return {
    stats, tilePx,
    setGrid(tiles, side, span) { grid = { tiles, side, span }; },
    uploadMask(src) { upload(tex.mask, src, false); },
    uploadFill(src) { upload(tex.fill, src, true); },
    uploadBorders(segs) {
      const out = new Float32Array((segs.length >> 2) * 24);
      let o = 0;
      const put = (x, y, a, b) => { out[o++] = x; out[o++] = y; out[o++] = a; out[o++] = b; };
      for (let i = 0; i < segs.length; i += 4) {
        const x1 = segs[i], y1 = segs[i + 1], x2 = segs[i + 2], y2 = segs[i + 3];
        const l = Math.hypot(x2 - x1, y2 - y1) || 1, dx = (x2 - x1) / l, dy = (y2 - y1) / l;
        put(x1, y1, -dx - dy, -dy + dx); put(x1, y1, -dx + dy, -dy - dx);                  // a1, a2
        put(x2, y2, dx - dy, dy + dx); put(x2, y2, dx - dy, dy + dx);                      // b1, b1
        put(x1, y1, -dx + dy, -dy - dx); put(x2, y2, dx + dy, dy - dx);                    // a2, b2
      }
      if (lines) gl.deleteBuffer(lines);
      lines = buffer(out);
      lineCount = out.length / 4;
    },
    uploadSea(bytes, n) {
      seaN = n;
      gl.bindTexture(gl.TEXTURE_2D, tex.sea);
      gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.LUMINANCE, n, n, 0, gl.LUMINANCE, gl.UNSIGNED_BYTE, bytes);
    },
    uploadAtlas(atlas) {
      shadowCell = atlas.shadow;
      upload(tex.atlas, atlas.canvas, true);
      gl.generateMipmap(gl.TEXTURE_2D);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    },
    has: t => baked.has(t),
    // массивы ниже общие: читать сразу, не хранить (содержимое меняется в следующем кадре)
    visible(cam) { fillVisible(cam); return visBuf; },
    // плитки, которые нужны в этом кадре (пусто при общем виде)
    wanted(cam) { return isDetail(cam, fillVisible(cam)) ? visBuf : NONE; },
    // чёткий слой деревьев плитки (для zoom >= WIND_ZOOM); старые буферы плитки освобождаются
    setTrees(t, list) {
      const old = treeSets.get(t);
      if (old) freeCells(old);
      treeSets.set(t, cellsFrom(list));
      treeGridDirty = true;
    },
    reset() {
      for (const [t, b] of baked) release(t, b);
      baked.clear();
      for (const s of treeSets.values()) freeCells(s);
      treeSets.clear();
      treeGrid.clear(); treeGridDirty = false;
      if (ov) { gl.deleteTexture(ov.tex); gl.deleteFramebuffer(ov.fbo); ov = null; }
      stats.chunks = 0;
    },
    // запечь (или перезапечь) плитку; margin — деревья с запасом по краям, чтобы кроны не обрезались на стыках
    bake(t, canvas, margin) {
      let b = baked.get(t);
      if (b) baked.delete(t); else b = target(tilePx, t);
      baked.set(t, b);                                      // в конец очереди LRU
      bakeInto(b, tilePx, canvas);
      // статичный слой деревьев (вдали от ветра): прозрачная текстура вдвое меньше плитки
      const tpx = tilePx / 2, cells = cellsFrom(margin);
      if (!b.trees) b.trees = target(tpx, b);
      gl.bindFramebuffer(gl.FRAMEBUFFER, b.trees.fbo);
      gl.viewport(0, 0, tpx, tpx);
      gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT);
      bakeCam.x = b.x + b.size / 2; bakeCam.y = b.y + b.size / 2; bakeCam.scale = tpx / b.size; bakeCam.viewW = bakeCam.viewH = tpx;
      let n = 0;
      for (let i = 0; i < cells.length; i++) { const c = cells[i]; if (c.x - 12 < b.x + b.size && c.x + TILE + 12 > b.x && c.y - 12 < b.y + b.size && c.y + TILE + 12 > b.y) bakeBuf[n++] = c; }
      drawTreeCells(bakeCam, 1, 0, bakeBuf, n, false, 0);
      for (let i = 0; i < n; i++) bakeBuf[i] = null;
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.bindTexture(gl.TEXTURE_2D, b.trees.tex);
      gl.generateMipmap(gl.TEXTURE_2D);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
      freeCells(cells);
      stats.chunks = baked.size;
    },
    // общий вид мира: перезапекается при каждой новой дорожной сети и т.п.
    bakeOverview(canvas) {
      if (!ov) ov = target(ovPx, { x: 0, y: 0, size: worldW });
      bakeInto(ov, ovPx, canvas);
    },

    draw(cam, time = 0) {
      gl.viewport(0, 0, canvas.width, canvas.height);
      gl.disable(gl.BLEND);
      const hw = cam.viewW / 2 / cam.scale, hh = cam.viewH / 2 / cam.scale;
      const x0 = cam.x - hw, y0 = cam.y - hh, x1 = cam.x + hw, y1 = cam.y + hh;
      if (x0 < 0 || y0 < 0 || x1 > worldW || y1 > worldH) {
        gl.useProgram(seaP.prog);
        gl.uniform2f(seaP.u.uCam, cam.x, cam.y); gl.uniform1f(seaP.u.uScale, cam.scale); gl.uniform2f(seaP.u.uView, cam.viewW, cam.viewH);
        attribs(screen, 2, 0, 0, 0, 2);
        gl.drawArrays(gl.TRIANGLES, 0, 6);
      }
      // frustum culling: рисуются только плитки, пересекающие экран (на телефоне обычно 2–6)
      const nv = fillVisible(cam), detail = isDetail(cam, nv);
      let nr = 0;
      if (detail) for (let i = 0; i < nv; i++) if (baked.has(visBuf[i])) readyBuf[nr++] = visBuf[i];
      gl.useProgram(chunkP.prog);
      camera(chunkP.u, cam);
      gl.uniform1f(chunkP.u.uN, seaN);
      gl.uniform1f(chunkP.u.uPx, 1 / cam.scale);
      gl.uniform2f(chunkP.u.uSize, worldW, worldH);
      bind(1, tex.mask, chunkP.u.uMask); bind(2, tex.fill, chunkP.u.uFill); bind(3, tex.sea, chunkP.u.uSea);
      attribs(screen, 2, 0, 0, 0, 2);
      stats.drawn = 0;
      if (ov && (!detail || nr < nv)) {                     // общий вид: вдали (ОДИН вызов на весь мир) или пока плитки запекаются
        bind(0, ov.tex, chunkP.u.uTex);
        gl.uniform4f(chunkP.u.uRect, 0, 0, worldW, worldH);
        gl.drawArrays(gl.TRIANGLES, 0, 6);
        stats.drawn++;
      }
      for (let i = 0; i < nr; i++) {
        const t = readyBuf[i], b = baked.get(t);
        baked.delete(t); baked.set(t, b);                    // LRU: использована только что
        bind(0, b.tex, chunkP.u.uTex);
        gl.uniform4f(chunkP.u.uRect, b.x, b.y, b.size, b.size);
        gl.drawArrays(gl.TRIANGLES, 0, 6);
        stats.drawn++;
      }
      if (detail && baked.size > Math.max(MAX_TILES, nv + 2)) {   // освобождаем самые давние плитки вне кадра
        keepSet.clear();
        for (let i = 0; i < nv; i++) keepSet.add(visBuf[i]);
        const gone = evictLru(baked, Math.max(MAX_TILES, nv + 2), keepSet, release);
        stats.evicted += gone.length;
      }
      if (detail) stats.chunks = baked.size;
      if (cam.scale < WIND_ZOOM) {                          // статичные деревья плиток
        gl.enable(gl.BLEND);
        gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
        gl.useProgram(layerP.prog);
        camera(layerP.u, cam);
        bind(2, tex.fill, layerP.u.uFill);
        attribs(screen, 2, 0, 0, 0, 2);
        for (let i = 0; i < nr; i++) {
          const b = baked.get(readyBuf[i]);
          bind(0, b.trees.tex, layerP.u.uTex);
          gl.uniform4f(layerP.u.uRect, b.x, b.y, b.size, b.size);
          gl.drawArrays(gl.TRIANGLES, 0, 6);
        }
        gl.disable(gl.BLEND);
      } else {                                              // живые деревья: только клетки из ячеек сетки под камерой
        if (treeGridDirty) rebuildTreeGrid();
        const m = TILE / 2 + 12;
        const q = treeGrid.query(x0 - m, y0 - m, x1 + m, y1 + m, cellBuf);
        let n = 0;
        for (let i = 0; i < q; i++) { const c = cellBuf[i]; if (c.x - 12 < x1 && c.x + TILE + 12 > x0 && c.y - 12 < y1 && c.y + TILE + 12 > y0) cellBuf[n++] = c; }
        drawTreeCells(cam, -1, 2, cellBuf, n, true, time);
      }
      if (lineCount) {
        gl.useProgram(lineP.prog);
        camera(lineP.u, cam);
        gl.uniform1f(lineP.u.uW, borderWidth(cam.scale));
        gl.uniform1f(lineP.u.uN, seaN);
        bind(1, tex.mask, lineP.u.uMask); bind(3, tex.sea, lineP.u.uSea);
        attribs(lines, 2, 0, 2, 2, 4);
        gl.drawArrays(gl.TRIANGLES, 0, lineCount);
      }
    },
  };
}

// ---------- стены и форты (2D-слой поверх карты; логика в forts.js) ----------
const WALL_STONE = '#7a756d', WALL_TOP = '#969188', WALL_LINE = '#24221f';
const wseg = (w, i) => {
  const n = w.segs.length, k = u => [w.ax + (w.bx - w.ax) * u, w.ay + (w.by - w.ay) * u];
  const a = k(i / n), b = k((i + 1) / n);
  return [a[0], a[1], b[0], b[1]];
};
// стены: толстая каменная лента 10 px, зубцы, тень вправо-вниз, башенки каждые 90 px, ворота на дорогах
// положение ворот в мире: { d — расстояние от точки a, x, y, ux, uy } или null
function gateSpot(w) {
  const L = w.len || 1, ux = (w.bx - w.ax) / L, uy = (w.by - w.ay) / L;
  if (w.gate) return { d: w.gate.d, x: w.gate.G[0], y: w.gate.G[1], ux, uy };
  const n = w.segs.length, gi = w.segs.findIndex(g => g.gate);
  if (gi < 0) return null;
  const d = (gi + 0.5) / n * L;
  return { d, x: w.ax + ux * d, y: w.ay + uy * d, ux, uy };
}
// Форты, стены, башенки и ворота строго сверху. Всё рисуется внутри одного блока трансформации камеры (мировые координаты),
// поэтому при скролле и зуме ничего не пересчитывается и не мерцает. Стена пропускается, только если оба конца и центр дальше 700 px за краем экрана.
const fortCache = new Map();
// есть ли в центре спрайта хоть какой-то непрозрачный пиксель (проверяется один раз на каждый вид башни)
function hasInk(c, centre, SS) {
  const d = c.getImageData(Math.round(centre) - 8, Math.round(centre) - 8, 16, 16).data;
  for (let i = 3; i < d.length; i += 4) if (d[i] > 0) return true;
  return false;
}
function fortSprite(lv, col) {
  const key = lv + col;
  let cv = fortCache.get(key);
  if (!cv) {
    const SS = 4, half = 34;
    cv = document.createElement('canvas'); cv.width = cv.height = half * 2 * SS;
    const c = cv.getContext('2d'); c.scale(SS, SS); c.translate(half, half);
    drawFortStatic(c, lv, col);
    if (!hasInk(c, half * SS, SS)) {                  // пустой спрайт (сбой отрисовки): рисуем запасной круг, а не одну тень
      c.setTransform(SS, 0, 0, SS, half * SS, half * SS);
      c.beginPath(); c.arc(0, 0, 15, 0, Math.PI * 2); c.fillStyle = '#8c867c'; c.fill(); c.lineWidth = 1.4; c.strokeStyle = '#1a1817'; c.stroke();
    }
    fortCache.set(key, cv);
  }
  return cv;
}
import { drawWall as drawWallArt, drawBarbican, CONFIG as WALL_ART } from './wall.js?v=400';
const WALL_SCALE = 1.27, wallFx = new WeakMap();   // стена рисуется из wall.js: U = 48 * 1.27 = 61 ед. мира
export function drawWalls(ctx, cam, dpr, econs, t, W) {
  const sc = cam.scale;
  ctx.setTransform(dpr * sc, 0, 0, dpr * sc, (cam.viewW / 2 - cam.x * sc) * dpr, (cam.viewH / 2 - cam.y * sc) * dpr);
  const sx = x => (x - cam.x) * sc + cam.viewW / 2, sy = y => (y - cam.y) * sc + cam.viewH / 2;
  const far = (x, y, m) => sx(x) < -m || sy(y) < -m || sx(x) > cam.viewW + m || sy(y) > cam.viewH + m;
  const near = (x, y) => !far(x, y, 180);
  const cut = (a, b, g0, g1) => { if (b <= g0 || a >= g1) return [[a, b]]; const o = []; if (a < g0) o.push([a, g0]); if (b > g1) o.push([g1, b]); return o; };
  const shots = (W && W.shots) || [];
  ctx.lineCap = 'butt';
  const tops = [], runs = [], bodies = [];
  for (const e of econs) {
    const col = 'rgb(' + COLORS[e.id % COLORS.length].join(',') + ')';
    for (const w of e.walls || []) {
      if (far(w.ax, w.ay, 700) && far(w.bx, w.by, 700) && far((w.ax + w.bx) / 2, (w.ay + w.by) / 2, 700)) continue;
      const lv = w.level || 1, L = w.len || 1, n = w.segs.length, seg = L / n, gate = gateSpot(w);
      const whole = sc >= 0.12 && w.segs.every(g => g.hp > 0);             // целая стена (в т.ч. с воротами): «Стена с тремя башнями»
      if (whole) bodies.push({ w, e, hp: w.segs.reduce((q, g) => q + g.hp / (g.max || 1), 0) / n });
      const ux = (w.bx - w.ax) / L, uy = (w.by - w.ay) / L, mx0 = (w.ax + w.bx) / 2, my0 = (w.ay + w.by) / 2;
      let cap = null, cd = Infinity;                                            // свой город или столица, ближайшие к середине стены
      for (const q of [W && W.caps && W.caps[e.id], ...e.buildings.filter(b => b.kind === 'city' || b.kind === 'castle')]) if (q) { const d = Math.hypot(q.x - mx0, q.y - my0); if (d < cd) { cd = d; cap = q; } }
      const outer = cap ? (Math.sign(-uy * (mx0 - cap.x) + ux * (my0 - cap.y)) || 1) : 1;
      const P = d => [w.ax + ux * d, w.ay + uy * d], list = [];
      for (let i = 0; i < n; i++) {
        const a = i * seg, b = (i + 1) * seg;
        if (w.segs[i].hp <= 0) { if (sc >= 0.25) runs.push({ kind: 'rub', w, a, b, seed: w.id * 977 + i + e.id * 31, lv }); continue; }
        for (const [p, q] of gate ? cut(a, b, gate.d - GATE_HALF, gate.d + GATE_HALF) : [[a, b]]) {
          if (q - p < 0.4) continue;
          const last = list[list.length - 1];
          if (last && Math.abs(last[1] - p) < 0.01) last[1] = q; else list.push([p, q]);
        }
      }
      if (!whole) for (const [p, q] of list) runs.push({ kind: 'run', w, a: p, b: q, lv, outer, seg, P });
      if (sc < 0.12) continue;
      const hpOf = i => w.segs[i].hp / (w.segs[i].max || 1);
      for (let d = WALL_TOWER; !whole && d < L - 20; d += WALL_TOWER) {          // промежуточные башенки каждые 90 px
        if (gate && Math.abs(d - gate.d) < GATE_HALF + 16) continue;
        const i = Math.min(n - 1, Math.floor(d / seg));
        if (w.segs[i].hp <= 0) continue;
        const [x, y] = P(d);
        if (near(x, y)) tops.push({ y, draw: () => drawWallTower(ctx, lv, x, y, col, t, hpOf(i)) });
      }
      if (gate && near(gate.x, gate.y)) {
        const gi = Math.min(n - 1, Math.floor(gate.d / seg));
        tops.push({ y: gate.y, draw: () => { if (whole) { try { drawBarbican(ctx, gate.x, gate.y, Math.atan2(uy, ux), 1, t); } catch (err) { console.error('gate draw', err); } } else drawGateTop(ctx, lv, gate.x, gate.y, ux, uy, col, t, hpOf(gi)); } });
      }
    }
  }
  for (const { w, e, hp } of bodies) {                                  // ошибка в отрисовке стены не должна останавливать кадр
    try {
      const view = l => WALL_ART.gameLevel[Math.min(5, Math.max(1, l || 1))], now = Date.now() / 1000;
      let fx = wallFx.get(w);
      if (!fx) wallFx.set(w, fx = { lv: w.level || 1, prev: 0, t0: -9 });
      if (fx.lv !== (w.level || 1)) { fx.prev = view(fx.lv); fx.lv = w.level || 1; fx.t0 = now; }
      const el = now - fx.t0, st = { hp, time: t, seed: w.id * 977 + e.id * 31, noForts: true, noDecor: true, badge: 1 / sc, buildProgress: w.born ? Math.min(1, (Date.now() - w.born) / (WALL_ART.build.time * 1000)) : 1 };
      if (el < WALL_ART.upgrade.dustTime) { st.dust = el; if (el < WALL_ART.upgrade.fade && fx.prev !== view(fx.lv)) { st.prevLevel = fx.prev; st.fade = el / WALL_ART.upgrade.fade; } }
      drawWallArt(ctx, w.ax, w.ay, w.bx, w.by, view(w.level), WALL_SCALE, st);
    } catch (err) { if (!drawWalls.err) { drawWalls.err = 1; console.error('wall draw', err); } }
  }
  // 1) тени пролётов, 2) пролёты и руины, 3) башни и ворота поверх стыков — порядок фиксирован, не зависит от камеры
  for (const r of runs) if (r.kind === 'run') { const [x0, y0] = r.P(r.a), [x1, y1] = r.P(r.b); wallShadow(ctx, r.lv, x0, y0, x1, y1); }
  for (const r of runs) {
    if (r.kind === 'run') {
      const [x0, y0] = r.P(r.a), [x1, y1] = r.P(r.b);
      if (sc < 0.12) { ctx.lineWidth = WALL_W[r.lv]; ctx.strokeStyle = '#7a756d'; ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(x1, y1); ctx.stroke(); }
      else drawWallRun(ctx, r.lv, x0, y0, x1, y1, r.outer, r.a, r.seg);
    } else {
      const w = r.w, L = w.len, ux = (w.bx - w.ax) / L, uy = (w.by - w.ay) / L;
      if (near(w.ax + ux * r.a, w.ay + uy * r.a)) drawWallRubble(ctx, w.ax + ux * r.a, w.ay + uy * r.a, w.ax + ux * r.b, w.ay + uy * r.b, t, r.lv, r.seed);
    }
  }
  tops.sort((a, b) => a.y - b.y); for (const e of tops) e.draw();
  // главные башни (форты): кеш-спрайт основания + живой слой (флаг, баллиста, дым); при HP <= 0 — руины
  for (const e of econs) {
    const col = 'rgb(' + COLORS[e.id % COLORS.length].join(',') + ')';
    for (const b of e.buildings) {
      if (b.kind !== 'fort' || !near(b.x, b.y)) continue;
      const lv = Math.max(1, b.lv || 1), seed = b.id * 131 + e.id;
      ctx.save(); ctx.translate(b.x, b.y);
      if (b.hp <= 0) drawFortRuins(ctx, t, seed);
      else {
        ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over'; ctx.shadowBlur = 0; ctx.setLineDash([]);   // башня не наследует состояние холста от стен
        drawFortStatic(ctx, lv, col);                  // корпус башни рисуется напрямую, без кэш-спрайта: обрезать и потерять его нечему
        const sh = shots.find(s => s.x0 === b.x && s.life > 0);
        const aim = sh ? Math.atan2(sh.y1 - sh.y0, sh.x1 - sh.x0) : Math.sin(t * 0.5 + b.id) * 0.9;
        drawFortLive(ctx, lv, col, t, aim, b.hp / maxHpOf('fort', lv), seed);
      }
      ctx.restore();
    }
  }
}
const WALL_TOWER = 180;

// предпросмотр стены: линия, цена по длине и состояние (зелёная — можно, красная — нельзя)
export function drawWallPreview(ctx, cam, dpr, a, b, plan, label) {
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  const sc = cam.scale, S = (x, y) => [(x - cam.x) * sc + cam.viewW / 2, (y - cam.y) * sc + cam.viewH / 2];
  const [ax, ay] = S(a.x, a.y);
  const ring = (x, y) => { ctx.beginPath(); ctx.arc(x, y, Math.max(14, 26 * sc), 0, 6.2832); ctx.lineWidth = 3; ctx.strokeStyle = '#ffd45a'; ctx.stroke(); };
  ring(ax, ay);
  if (!b) return;
  const [bx, by] = S(b.x, b.y), col = plan && plan.ok ? '#6dff8a' : '#ff6a5a';
  ring(bx, by);
  ctx.lineCap = 'round'; ctx.setLineDash([10, 7]);
  for (const [w, c] of [[8, 'rgba(0,0,0,0.55)'], [4, col]]) { ctx.lineWidth = w; ctx.strokeStyle = c; ctx.beginPath(); ctx.moveTo(ax, ay); ctx.lineTo(bx, by); ctx.stroke(); }
  ctx.setLineDash([]);
  if (label) {
    ctx.font = '700 13px system-ui, sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    const mx = (ax + bx) / 2, my = (ay + by) / 2, w = ctx.measureText(label).width + 16;
    ctx.fillStyle = 'rgba(12,14,20,0.88)'; ctx.fillRect(mx - w / 2, my - 13, w, 26);
    ctx.strokeStyle = col; ctx.lineWidth = 1.5; ctx.strokeRect(mx - w / 2, my - 13, w, 26);
    ctx.fillStyle = '#fff'; ctx.fillText(label, mx, my);
  }
}

// выстрелы фортов (трассеры) и радиус обстрела выбранного форта
export function drawFortFx(ctx, cam, dpr, shots, fort, range) {
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  const sc = cam.scale, S = (x, y) => [(x - cam.x) * sc + cam.viewW / 2, (y - cam.y) * sc + cam.viewH / 2];
  if (fort) {
    const [x, y] = S(fort.x, fort.y);
    ctx.beginPath(); ctx.arc(x, y, range * sc, 0, 6.2832); ctx.fillStyle = 'rgba(255,90,60,0.08)'; ctx.fill();
    ctx.setLineDash([8, 6]); ctx.lineWidth = 2; ctx.strokeStyle = 'rgba(255,120,90,0.8)'; ctx.stroke(); ctx.setLineDash([]);
  }
  for (const s of shots || []) {
    const [x0, y0] = S(s.x0, s.y0), [x1, y1] = S(s.x1, s.y1), k = Math.max(0, s.life / 0.35);
    ctx.lineCap = 'round'; ctx.strokeStyle = `rgba(255,214,120,${k})`; ctx.lineWidth = 2.5; ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(x0 + (x1 - x0) * (1 - k * 0.3), y0 + (y1 - y0) * (1 - k * 0.3)); ctx.stroke();
    ctx.beginPath(); ctx.arc(x1, y1, 6 * (1 - k) + 2, 0, 6.2832); ctx.fillStyle = `rgba(255,120,40,${k})`; ctx.fill();
  }
}

// Круг досягаемости стены (520 px) вокруг стартовой башни; кольца: зелёное — в досягаемости, красное — дальше
export function drawWallReach(ctx, cam, dpr, start, nodes, t) {
  const R = 520, sx = (start.x - cam.x) * cam.scale + cam.viewW / 2, sy = (start.y - cam.y) * cam.scale + cam.viewH / 2;
  ctx.save(); ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.beginPath(); ctx.arc(sx, sy, R * cam.scale, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(120, 220, 100, 0.06)'; ctx.fill();
  ctx.setLineDash([10, 8]); ctx.lineWidth = 2; ctx.strokeStyle = 'rgba(120, 220, 100, 0.55)'; ctx.stroke(); ctx.setLineDash([]);
  for (const n of nodes) {
    if (n.x === start.x && n.y === start.y) continue;
    const px = (n.x - cam.x) * cam.scale + cam.viewW / 2, py = (n.y - cam.y) * cam.scale + cam.viewH / 2;
    const d = Math.hypot(n.x - start.x, n.y - start.y), pulse = 20 + Math.sin(t * 5) * 3;
    ctx.beginPath(); ctx.arc(px, py, pulse, 0, Math.PI * 2); ctx.lineWidth = 3;
    ctx.strokeStyle = d <= R ? `rgba(120, 255, 90, ${0.6 + 0.4 * Math.sin(t * 5)})` : 'rgba(230, 70, 60, 0.85)';
    ctx.stroke();
  }
  ctx.restore();
}
