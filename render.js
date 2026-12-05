// Отрисовка карты через WebGL. Три прохода:
//  1. экран целиком: местность + заливка стран (только суша), а за берегом — бесконечный океан с рябью и прибоем;
//  2. деревья пачками по видимым клеткам: тени и кроны, ветер считается в вершинном шейдере;
//  3. верхний слой: столицы и названия.
const HEAD = `
#ifdef GL_FRAGMENT_PRECISION_HIGH
precision highp float;
#else
precision mediump float;
#endif
`;
const MAP_VS = `
attribute vec2 aPos;
uniform vec2 uCam; uniform float uScale; uniform vec2 uView;
varying vec2 vW;
void main() {
  gl_Position = vec4(aPos, 0.0, 1.0);
  vW = uCam + vec2(aPos.x, -aPos.y) * uView * 0.5 / uScale;
}`;
const MAP_FS = HEAD + `
uniform sampler2D uBase, uMask, uFill, uSea;
uniform vec2 uWorld; uniform float uT, uScale, uN;
varying vec2 vW;
float hash(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
void main() {
  vec2 uv = vW / uWorld;
  vec2 suv = (clamp(uv, 0.0, 1.0) * (uN - 1.0) + 0.5) / uN;
  float d = texture2D(uSea, suv).r * 255.0 - 128.0;
  if (uv.x < 0.0 || uv.y < 0.0 || uv.x > 1.0 || uv.y > 1.0) d = 127.0;
  float px = 1.0 / uScale;
  vec3 base = texture2D(uBase, uv).rgb;
  vec4 fill = texture2D(uFill, uv);
  float lake = texture2D(uMask, uv).a;
  vec3 land = mix(base * (1.0 - fill.a) + fill.rgb, base, lake);

  float w = d + sin(vW.x * 0.045 + vW.y * 0.021) * 2.5 + sin(vW.y * 0.057 - vW.x * 0.017) * 2.0;
  vec3 sea = mix(vec3(0.20, 0.27, 0.28), vec3(0.14, 0.23, 0.27), smoothstep(0.0, 18.0, w));
  sea = mix(sea, vec3(0.098, 0.18, 0.23), smoothstep(18.0, 52.0, w));
  sea = mix(sea, vec3(0.059, 0.118, 0.157), smoothstep(50.0, 120.0, w));

  // рябь: у каждого сектора свой хеш — место, длина (8–24 px) и фаза, поэтому рядов нет
  vec2 id = floor(vW / vec2(90.0, 70.0));
  vec2 k = mod(id, 289.0);
  float h1 = hash(k), h2 = hash(k + 17.3), h3 = hash(k + 41.7), h4 = hash(k + 73.1);
  vec2 p = vW - id * vec2(90.0, 70.0) - vec2(22.0 + h1 * 46.0, 12.0 + h2 * 46.0);
  p.x -= sin(uT * 0.6 + h3 * 6.28318) * 7.0;
  float half_ = 4.0 + 8.0 * h3;
  float arc = (1.0 - smoothstep(0.5, 1.1 + px, abs(p.y - p.x * p.x * 0.016))) * (1.0 - smoothstep(half_ * 0.55, half_, abs(p.x)));
  float alpha = max(0.0, sin(uT * 1.2 + h4 * 6.28318)) * 0.25;
  sea = mix(sea, vec3(0.45, 0.55, 0.58), arc * alpha * step(0.38, hash(k + 5.9)) * smoothstep(14.0, 40.0, d));

  // прибой: цикл 3.5 с, пена накатывает на песок и отступает
  float ph = uT * 6.28318 / 3.5 + sin(vW.x * 0.012) + sin(vW.y * 0.015);
  float run = 0.5 - 0.5 * cos(ph);
  float edge = mix(11.0, -7.0, run);
  float soft = 1.2 + px;
  vec3 col = mix(land, sea, smoothstep(-soft * 0.6, soft * 0.6, d));
  float wash = smoothstep(edge - 1.0, edge + 2.0, w) * (1.0 - smoothstep(-1.0, 1.0, w));
  col = mix(col, vec3(0.30, 0.37, 0.37), wash * 0.6);
  float foam = 1.0 - smoothstep(0.8, 1.6 + soft, abs(w - edge));
  col = mix(col, vec3(0.765, 0.82, 0.84), foam * (0.30 + 0.30 * run));
  float far = 1.0 - smoothstep(0.4, soft, abs(w - 24.0 + 7.0 * sin(ph + 1.8)));
  col = mix(col, vec3(0.5, 0.6, 0.63), far * 0.2);
  float line = 1.0 - smoothstep(0.5, 0.8 + px, abs(d + 0.8));
  col = mix(col, vec3(0.09, 0.08, 0.07), line * 0.6 * (1.0 - foam));
  gl_FragColor = vec4(col, 1.0);
}`;
const SPR_VS = `
attribute vec2 aPos, aTex;
attribute vec3 aWind;
uniform vec2 uCam, uView, uWorld; uniform float uScale, uT;
varying vec2 vTex, vUv;
void main() {
  vec2 p = aPos;
  p.x += sin(uT * 1.5 + aWind.x * 0.02 + aWind.y * 0.02) * 1.8 * aWind.z;
  vec2 ndc = (p - uCam) * uScale / uView * 2.0;
  gl_Position = vec4(ndc.x, -ndc.y, 0.0, 1.0);
  vTex = aTex; vUv = p / uWorld;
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
  if (d > -1.0 || texture2D(uMask, vUv).a > 0.5) discard;     // над водой границы нет
  gl_FragColor = vec4(0.071, 0.063, 0.055, 1.0);
}`;

const TILE = 256;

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

export function createRenderer(canvas, worldW, worldH) {
  const gl = canvas.getContext('webgl', { alpha: false, antialias: false });
  if (!gl) throw new Error('WebGL недоступен');
  const mapP = program(gl, MAP_VS, MAP_FS, ['aPos'], ['uCam', 'uScale', 'uView', 'uWorld', 'uT', 'uN', 'uBase', 'uMask', 'uFill', 'uSea']);
  const sprP = program(gl, SPR_VS, SPR_FS, ['aPos', 'aTex', 'aWind'], ['uCam', 'uScale', 'uView', 'uWorld', 'uT', 'uTex', 'uFill', 'uTint']);
  const lineP = program(gl, LINE_VS, LINE_FS, ['aPos', 'aDir'], ['uCam', 'uScale', 'uView', 'uWorld', 'uW', 'uN', 'uSea', 'uMask']);
  let lines = null, lineCount = 0;
  const buffer = data => {
    const b = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, b);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(data), gl.STATIC_DRAW);
    return b;
  };
  const screen = buffer([-1, -1, 1, -1, -1, 1, -1, 1, 1, -1, 1, 1]);
  const topQuad = [];
  for (const [a, b] of [[0, 0], [1, 0], [0, 1], [0, 1], [1, 0], [1, 1]]) topQuad.push(a * worldW, b * worldH, a, b, 0, 0, 0);
  const top = buffer(topQuad);
  const makeTex = () => {
    const t = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, t);
    for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR],
      [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
    return t;
  };
  const tex = { base: makeTex(), mask: makeTex(), fill: makeTex(), top: makeTex(), sea: makeTex(), atlas: makeTex() };
  const upload = (t, src, premul) => {
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, premul);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, src);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
  };
  const bind = (unit, t, loc) => { gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D, t); gl.uniform1i(loc, unit); };
  const attribs = (b, layout, stride) => {
    gl.bindBuffer(gl.ARRAY_BUFFER, b);
    for (let i = 0; i < 3; i++) {
      if (i >= layout.length) { gl.disableVertexAttribArray(i); continue; }
      gl.enableVertexAttribArray(i);
      gl.vertexAttribPointer(i, layout[i][0], gl.FLOAT, false, stride * 4, layout[i][1] * 4);
    }
  };
  const camera = (u, cam, t) => {
    gl.uniform2f(u.uCam, cam.x, cam.y);
    gl.uniform1f(u.uScale, cam.scale);
    gl.uniform2f(u.uView, cam.viewW, cam.viewH);
    gl.uniform2f(u.uWorld, worldW, worldH);
    gl.uniform1f(u.uT, t);
  };

  let seaN = 2, trees = null, shadows = null, chunks = [];
  return {
    maxTexture: gl.getParameter(gl.MAX_TEXTURE_SIZE),
    uploadBase(src) { upload(tex.base, src, false); },
    uploadMask(src) { upload(tex.mask, src, false); },
    uploadFill(src) { upload(tex.fill, src, true); },
    uploadTop(src) { upload(tex.top, src, true); },
    uploadBorders(segs) {
      const out = [];
      for (let i = 0; i < segs.length; i += 4) {
        const [x1, y1, x2, y2] = segs.slice(i, i + 4);
        const l = Math.hypot(x2 - x1, y2 - y1) || 1, dx = (x2 - x1) / l, dy = (y2 - y1) / l;
        const a1 = [x1, y1, -dx - dy, -dy + dx], a2 = [x1, y1, -dx + dy, -dy - dx];
        const b1 = [x2, y2, dx - dy, dy + dx], b2 = [x2, y2, dx + dy, dy - dx];
        out.push(...a1, ...a2, ...b1, ...b1, ...a2, ...b2);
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
    // деревья раскладываются по клеткам TILE x TILE; на кадре рисуются только клетки в экране
    uploadTrees(list, atlas) {
      upload(tex.atlas, atlas.canvas, true);
      gl.generateMipmap(gl.TEXTURE_2D);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
      const cells = new Map();
      for (const t of list) {
        const key = Math.floor(t.y / TILE) * 1000 + Math.floor(t.x / TILE);
        if (!cells.has(key)) cells.set(key, []);
        cells.get(key).push(t);
      }
      const crown = [], shade = [];
      const quad = (out, t, cell, cx, cy, hx, hy, rot, wind) => {
        const c = Math.cos(rot), s = Math.sin(rot);
        for (const [a, b] of [[0, 0], [1, 0], [0, 1], [0, 1], [1, 0], [1, 1]]) {
          const x = (a * 2 - 1) * hx, y = (b * 2 - 1) * hy;
          out.push(cx + x * c - y * s, cy + x * s + y * c,
            (cell % 6 + 0.005 + a * 0.99) * 160 / 1024, (Math.floor(cell / 6) + 0.005 + b * 0.99) * 160 / 1024,
            t.x, t.y, wind * (b ? 0.45 : 1));
        }
      };
      chunks = [];
      let first = 0;
      for (const key of [...cells.keys()].sort((a, b) => a - b)) {
        const group = cells.get(key);
        for (const t of group) {
          const half = t.r * 1.05 * 80 / 58;
          quad(crown, t, t.k, t.x, t.y, half, half, 0, 1);
          quad(shade, t, atlas.shadow, t.x + t.r, t.y + t.r * 0.85, t.r * 2.1, t.r * 1.15, 0.62, 0);
        }
        chunks.push({ x: (key % 1000) * TILE, y: Math.floor(key / 1000) * TILE, first, count: group.length * 6 });
        first += group.length * 6;
      }
      if (trees) { gl.deleteBuffer(trees); gl.deleteBuffer(shadows); }
      trees = buffer(crown);
      shadows = buffer(shade);
    },

    draw(cam, time = 0) {
      const t = time % 3600;
      gl.viewport(0, 0, canvas.width, canvas.height);
      gl.disable(gl.BLEND);
      gl.useProgram(mapP.prog);
      camera(mapP.u, cam, t);
      gl.uniform1f(mapP.u.uN, seaN);
      bind(0, tex.base, mapP.u.uBase); bind(1, tex.mask, mapP.u.uMask); bind(2, tex.fill, mapP.u.uFill); bind(3, tex.sea, mapP.u.uSea);
      attribs(screen, [[2, 0]], 2);
      gl.drawArrays(gl.TRIANGLES, 0, 6);

      if (lineCount) {
        gl.useProgram(lineP.prog);
        camera(lineP.u, cam, t);
        gl.uniform1f(lineP.u.uW, Math.max(1.2, 2.2 / cam.scale));
        gl.uniform1f(lineP.u.uN, seaN);
        bind(1, tex.mask, lineP.u.uMask); bind(3, tex.sea, lineP.u.uSea);
        attribs(lines, [[2, 0], [2, 2]], 4);
        gl.drawArrays(gl.TRIANGLES, 0, lineCount);
      }

      gl.enable(gl.BLEND);
      gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
      gl.useProgram(sprP.prog);
      camera(sprP.u, cam, t);
      bind(2, tex.fill, sprP.u.uFill);
      const hw = cam.viewW / 2 / cam.scale + 50, hh = cam.viewH / 2 / cam.scale + 50;
      const seen = chunks.filter(c => c.x < cam.x + hw && c.x + TILE > cam.x - hw && c.y < cam.y + hh && c.y + TILE > cam.y - hh);
      bind(0, tex.atlas, sprP.u.uTex);
      for (const [buf, tint] of [[shadows, 0], [trees, 1]]) {
        if (!buf) continue;
        gl.uniform1f(sprP.u.uTint, tint);
        attribs(buf, [[2, 0], [2, 2], [3, 4]], 7);
        for (const c of seen) gl.drawArrays(gl.TRIANGLES, c.first, c.count);
      }
      gl.uniform1f(sprP.u.uTint, 0);
      bind(0, tex.top, sprP.u.uTex);
      attribs(top, [[2, 0], [2, 2], [3, 4]], 7);
      gl.drawArrays(gl.TRIANGLES, 0, 6);
    },
  };
}
