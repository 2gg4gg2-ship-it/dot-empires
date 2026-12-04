// Отрисовка карты через WebGL: местность и слой владений поверх неё. Камера сдвигает обе текстуры.
const VS = `
attribute vec2 aPos;
uniform vec2 uCam;
uniform float uScale;
uniform vec2 uView;
uniform vec2 uWorld;
varying vec2 vUv;
void main() {
  vec2 screen = (aPos - uCam) * uScale + uView * 0.5;
  vec2 ndc = screen / uView * 2.0 - 1.0;
  gl_Position = vec4(ndc.x, -ndc.y, 0.0, 1.0);
  vUv = aPos / uWorld;
}`;

// Слой владений загружен с premultipliedAlpha, поэтому смешивание простое
const FS = `
precision mediump float;
uniform sampler2D uBase;
uniform sampler2D uOver;
varying vec2 vUv;
void main() {
  vec4 b = texture2D(uBase, vUv);
  vec4 o = texture2D(uOver, vUv);
  gl_FragColor = vec4(b.rgb * (1.0 - o.a) + o.rgb, 1.0);
}`;

function compile(gl, type, src) {
  const sh = gl.createShader(type);
  gl.shaderSource(sh, src);
  gl.compileShader(sh);
  if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(sh));
  return sh;
}

function link(gl) {
  const prog = gl.createProgram();
  gl.attachShader(prog, compile(gl, gl.VERTEX_SHADER, VS));
  gl.attachShader(prog, compile(gl, gl.FRAGMENT_SHADER, FS));
  gl.linkProgram(prog);
  if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(prog));
  return prog;
}

function makeTex(gl) {
  const t = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, t);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  return t;
}

export function createRenderer(canvas, worldW, worldH) {
  const gl = canvas.getContext('webgl', { alpha: false, antialias: false });
  if (!gl) throw new Error('WebGL недоступен');
  const prog = link(gl);
  const aPos = gl.getAttribLocation(prog, 'aPos');
  const loc = {
    uCam: gl.getUniformLocation(prog, 'uCam'),
    uScale: gl.getUniformLocation(prog, 'uScale'),
    uView: gl.getUniformLocation(prog, 'uView'),
    uWorld: gl.getUniformLocation(prog, 'uWorld'),
    uBase: gl.getUniformLocation(prog, 'uBase'),
    uOver: gl.getUniformLocation(prog, 'uOver'),
  };
  const buf = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, buf);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([
    0, 0, worldW, 0, 0, worldH,
    0, worldH, worldW, 0, worldW, worldH,
  ]), gl.STATIC_DRAW);
  const texBase = makeTex(gl);
  const texOver = makeTex(gl);

  return {
    maxTexture: gl.getParameter(gl.MAX_TEXTURE_SIZE),

    uploadBase(src) {
      gl.bindTexture(gl.TEXTURE_2D, texBase);
      gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, src);
    },

    uploadOver(src) {
      gl.bindTexture(gl.TEXTURE_2D, texOver);
      gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, src);
      gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    },

    draw(cam) {
      gl.viewport(0, 0, canvas.width, canvas.height);
      gl.clearColor(0.05, 0.09, 0.12, 1);
      gl.clear(gl.COLOR_BUFFER_BIT);
      gl.useProgram(prog);
      gl.bindBuffer(gl.ARRAY_BUFFER, buf);
      gl.enableVertexAttribArray(aPos);
      gl.vertexAttribPointer(aPos, 2, gl.FLOAT, false, 0, 0);
      gl.uniform2f(loc.uCam, cam.x, cam.y);
      gl.uniform1f(loc.uScale, cam.scale);
      gl.uniform2f(loc.uView, cam.viewW, cam.viewH);
      gl.uniform2f(loc.uWorld, worldW, worldH);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, texBase);
      gl.uniform1i(loc.uBase, 0);
      gl.activeTexture(gl.TEXTURE1);
      gl.bindTexture(gl.TEXTURE_2D, texOver);
      gl.uniform1i(loc.uOver, 1);
      gl.drawArrays(gl.TRIANGLES, 0, 6);
    },
  };
}
