// Отрисовка карты через WebGL: одна текстура, а камера двигается в шейдере.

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

const FS = `
precision mediump float;
uniform sampler2D uMap;
varying vec2 vUv;
void main() {
  gl_FragColor = texture2D(uMap, vUv);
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

export function createRenderer(canvas, worldW, worldH) {
  const gl = canvas.getContext('webgl', { alpha: false, antialias: false });
  if (!gl) throw new Error('WebGL не поддерживается');

  const prog = link(gl);
  const aPos = gl.getAttribLocation(prog, 'aPos');
  const uCam = gl.getUniformLocation(prog, 'uCam');
  const uScale = gl.getUniformLocation(prog, 'uScale');
  const uView = gl.getUniformLocation(prog, 'uView');
  const uWorld = gl.getUniformLocation(prog, 'uWorld');

  // два треугольника, покрывающие весь мир
  const buf = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, buf);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([
    0, 0, worldW, 0, 0, worldH,
    0, worldH, worldW, 0, worldW, worldH,
  ]), gl.STATIC_DRAW);

  const tex = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, tex);
  // Размер текстуры не степень двойки: в WebGL1 нужны LINEAR без мипмапов и CLAMP_TO_EDGE
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);

  return {
    maxTexture: gl.getParameter(gl.MAX_TEXTURE_SIZE),

    uploadMap(source) {
      gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, source);
    },

    draw(cam) {
      gl.viewport(0, 0, canvas.width, canvas.height);
      gl.clearColor(0.05, 0.09, 0.12, 1);
      gl.clear(gl.COLOR_BUFFER_BIT);
      gl.useProgram(prog);
      gl.bindBuffer(gl.ARRAY_BUFFER, buf);
      gl.enableVertexAttribArray(aPos);
      gl.vertexAttribPointer(aPos, 2, gl.FLOAT, false, 0, 0);
      gl.uniform2f(uCam, cam.x, cam.y);
      gl.uniform1f(uScale, cam.scale);
      gl.uniform2f(uView, cam.viewW, cam.viewH);
      gl.uniform2f(uWorld, worldW, worldH);
      gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.drawArrays(gl.TRIANGLES, 0, 6);
    },
  };
}
