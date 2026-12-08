// halftone-3d: a 3D figure printed as a halftone.
// A shape (signed distance function) is raymarched and lit once per cell of
// a hexagonal screen; each cell is then printed as one round dot whose size
// is the tone, like newspaper print. The screen stays still while the
// figure turns, so the dots swell and shrink across the surface.
//
// One WebGL2 canvas, no dependencies. The canvas is transparent: the page
// behind it is the paper.
//
//   import { mount } from './halftone3d.js';
//   const fig = mount(el, { shape: 'saturn', ground: '#f2eee6', accent: '#e0522b' });
//   fig.set('Hello');   // morphs
//   fig.destroy();

import { HELPERS, resolveShape } from './shapes.js';

const DEFAULTS = {
  shape: 'saturn',      // a word (see shapes.js), any other word becomes 3D letters
  formula: null,        // GLSL body returning a distance for vec3 p; overrides shape
  accentFormula: null,  // GLSL body returning 1.0 where the accent goes (with formula)
  cell: 9,              // CSS px between dot centres
  dot: 1.0,             // dot size multiplier (1: darkest dots just touch)
  ground: '#f2eee6',    // page background (picks ink; the canvas stays transparent)
  ink: null,            // dot colour (null: near black on light grounds, warm white on dark)
  accent: null,         // colour for the shape's accent part (a ring, fins, snow); null: monochrome
  contrast: 0.8,        // tone curve: <1 opens the shadows, >1 deepens them
  angle: 0,             // screen angle, degrees (classic print uses 15 or 45)
  motion: null,         // spin | sway | still (null: spin, sway for words)
  speed: 0.3,           // spin speed, rad/s
  tilt: 0.3,            // camera looks down by this much, rad
  drawIn: 1.6,          // seconds for the dots to print in (0: at once)
  morph: 1.2,           // seconds for set() to blend one shape into the next
  interactive: true,    // drag to turn
  font: '800 180px Inter, "Helvetica Neue", Arial, sans-serif',
  maxDpr: 2
};

let colorCtx;
function rgb(css) {
  colorCtx = colorCtx || document.createElement('canvas').getContext('2d');
  colorCtx.fillStyle = '#000';
  colorCtx.fillStyle = css;
  const v = colorCtx.fillStyle;
  if (v[0] === '#') return [1, 3, 5].map(i => parseInt(v.slice(i, i + 2), 16) / 255);
  const m = v.match(/[\d.]+/g) || [0, 0, 0];
  return m.slice(0, 3).map(x => Number(x) / 255);
}
const luminance = c => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];

// ---------------------------------------------------------------------------
// words: exact distance field of the text (Felzenszwalb & Huttenlocher EDT)

function edt1d(f, n, d, v, z) {
  let k = 0;
  v[0] = 0; z[0] = -Infinity; z[1] = Infinity;
  for (let q = 1; q < n; q++) {
    let s = ((f[q] + q * q) - (f[v[k]] + v[k] * v[k])) / (2 * q - 2 * v[k]);
    while (s <= z[k]) { k--; s = ((f[q] + q * q) - (f[v[k]] + v[k] * v[k])) / (2 * q - 2 * v[k]); }
    k++; v[k] = q; z[k] = s; z[k + 1] = Infinity;
  }
  k = 0;
  for (let q = 0; q < n; q++) { while (z[k + 1] < q) k++; d[q] = (q - v[k]) * (q - v[k]) + f[v[k]]; }
}
function edt(grid, w, h) {
  const n = Math.max(w, h);
  const f = new Float64Array(n), d = new Float64Array(n), v = new Int32Array(n), z = new Float64Array(n + 1);
  for (let x = 0; x < w; x++) {
    for (let y = 0; y < h; y++) f[y] = grid[y * w + x];
    edt1d(f, h, d, v, z);
    for (let y = 0; y < h; y++) grid[y * w + x] = d[y];
  }
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) f[x] = grid[y * w + x];
    edt1d(f, w, d, v, z);
    for (let x = 0; x < w; x++) grid[y * w + x] = d[x];
  }
  return grid;
}
function textField(word, font) {
  const c = document.createElement('canvas');
  const g = c.getContext('2d');
  g.font = font;
  const m = g.measureText(word);
  const asc = m.actualBoundingBoxAscent || 130, desc = m.actualBoundingBoxDescent || 10;
  const left = m.actualBoundingBoxLeft || 0, right = m.actualBoundingBoxRight || m.width;
  const pad = 28;
  const tw = Math.ceil(left + right), th = Math.ceil(asc + desc);
  c.width = tw + pad * 2; c.height = th + pad * 2;
  g.font = font; g.fillStyle = '#fff'; g.textBaseline = 'alphabetic';
  g.fillText(word, pad + left, pad + asc);
  const { data } = g.getImageData(0, 0, c.width, c.height);
  const W = c.width, H = c.height, N = W * H;
  const outside = new Float64Array(N), inside = new Float64Array(N);
  for (let i = 0; i < N; i++) { const on = data[i * 4 + 3] > 127; outside[i] = on ? 0 : 1e20; inside[i] = on ? 1e20 : 0; }
  edt(outside, W, H); edt(inside, W, H);
  const k = Math.min(2.4 / tw, 1.0 / th);
  const field = new Float32Array(N);
  for (let i = 0; i < N; i++) field[i] = (Math.sqrt(outside[i]) - Math.sqrt(inside[i])) * k;
  return { field, w: W, h: H, halfW: (W * k) / 2, halfH: (H * k) / 2, depth: Math.min(0.1, th * k * 0.12) };
}

// ---------------------------------------------------------------------------
// shaders

const VERT = `#version 300 es
void main(){ vec2 p = vec2(float((gl_VertexID << 1) & 2), float(gl_VertexID & 2)); gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0); }`;

function textBody(slot) {
  return `
    vec4 tx = uTx${slot};
    vec2 uv = vec2(p.x / tx.x, -p.y / tx.y) * 0.5 + 0.5;
    vec2 cuv = clamp(uv, 0.0, 1.0);
    float d2 = texture(uTex${slot}, cuv).r + length((uv - cuv) * tx.xy * 2.0);
    // rounded front edges so the letters catch the light
    float r = 0.05;
    vec2 w = vec2(d2 + r, abs(p.z) - tx.z + r);
    return min(max(w.x, w.y), 0.0) + length(max(w, 0.0)) - r;`;
}

// Pass 1: one fragment per halftone cell. Raymarch through the cell centre,
// light the hit, write tone (r), hit (g), accent (b).
function cellShader(a, b) {
  return `#version 300 es
precision highp float;
uniform vec2 uRes;        // canvas size, device px
uniform float uCell;      // cell size, device px
uniform float uAngle;
uniform vec2 uHalf;      // half the grid size, device px
uniform mat3 uRot;
uniform float uMorph;
uniform sampler2D uTexA, uTexB;
uniform vec4 uTxA, uTxB;
out vec4 o;
${HELPERS}
float shapeA(vec3 p){ ${a.body} }
float shapeB(vec3 p){ ${b.body} }
float accentA(vec3 p){ ${a.accent} }
float accentB(vec3 p){ ${b.accent} }
float map(vec3 w){
  vec3 p = uRot * w;
  float d = shapeA(p);
  if (uMorph <= 0.0) return d;
  return mix(d, shapeB(p), uMorph);
}
vec3 normalAt(vec3 p){
  vec2 k = vec2(1.0, -1.0); float e = 0.0015;
  return normalize(k.xyy * map(p + k.xyy * e) + k.yyx * map(p + k.yyx * e) + k.yxy * map(p + k.yxy * e) + k.xxx * map(p + k.xxx * e));
}
float softShadow(vec3 p, vec3 l){
  float t = 0.03, res = 1.0;
  for (int i = 0; i < 40; i++) {
    float d = map(p + l * t);
    if (d < 0.0008) return 0.0;
    res = min(res, 8.0 * d / t);
    t += clamp(d, 0.012, 0.25);
    if (t > 3.5) break;
  }
  return clamp(res, 0.0, 1.0);
}
// centre of cell (col,row) in device px, in screen space
vec2 cellCentre(vec2 cr){
  float rowH = uCell * 0.8660254;
  vec2 g = vec2((cr.x + 0.5 + 0.5 * mod(cr.y, 2.0)) * uCell, (cr.y + 0.5) * rowH);
  vec2 c = g - uHalf; // the grid is centred on the canvas
  float a = radians(uAngle);
  return mat2(cos(a), sin(a), -sin(a), cos(a)) * c + 0.5 * uRes;
}
void main(){
  vec2 frag = cellCentre(floor(gl_FragCoord.xy));
  float m = min(uRes.x, uRes.y);
  vec2 uv = (frag - 0.5 * uRes) / m;
  vec3 ro = vec3(0.0, 0.0, 3.6);
  vec3 rd = normalize(vec3(uv * 0.8, -1.0)); // a little air around tall figures
  float b = dot(ro, rd), c = dot(ro, ro) - 1.7 * 1.7, h = b * b - c;
  o = vec4(0.0);
  if (h <= 0.0) return;
  float t = max(-b - sqrt(h), 0.0), tEnd = -b + sqrt(h);
  bool hit = false;
  for (int i = 0; i < 140; i++) {
    if (t > tEnd) break;
    float d = map(ro + rd * t);
    if (d < 0.0005 * t) { hit = true; break; }
    t += d * 0.85;
  }
  if (!hit) return;
  vec3 pos = ro + rd * t;
  vec3 n = normalAt(pos);
  vec3 L = normalize(vec3(-0.6, 0.62, 0.6));
  float diff = max(dot(n, L), 0.0);
  float sh = softShadow(pos + n * 0.004, L);
  // a point light up and to the left, so even flat faces get a gradient
  vec3 lp = vec3(-2.4, 2.2, 2.6);
  float fall = clamp(1.62 - 0.16 * length(lp - pos), 0.6, 1.0);
  float rim = pow(1.0 - max(dot(n, -rd), 0.0), 3.0);
  float tone = 0.04 + 0.96 * diff * mix(0.18, 1.0, sh) * fall + 0.10 * rim * sh;
  vec3 q = uRot * pos;
  float acc = uMorph < 0.5 ? accentA(q) : accentB(q);
  o = vec4(clamp(tone, 0.0, 1.0), 1.0, acc, 1.0);
}`;
}

// Pass 2: every pixel finds its nearest dot centres and prints them.
const DOT = `#version 300 es
precision highp float;
uniform vec2 uRes;
uniform vec2 uHalf;
uniform float uCell, uAngle, uDot, uDark, uDraw, uContrast, uHasAccent, uDpr;
uniform vec3 uInk, uAccent;
uniform sampler2D uCells;
out vec4 o;
float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
void main(){
  float a = radians(uAngle);
  mat2 R = mat2(cos(a), sin(a), -sin(a), cos(a));
  vec2 rowH = vec2(uCell, uCell * 0.8660254);
  // back into grid space (inverse of cellCentre)
  vec2 g = transpose(R) * (gl_FragCoord.xy - 0.5 * uRes) + uHalf;
  float row0 = floor(g.y / rowH.y);
  ivec2 size = textureSize(uCells, 0);
  float cov = 0.0, accW = 0.0;
  for (int dy = -1; dy <= 1; dy++) {
    float row = row0 + float(dy);
    float off = 0.5 * mod(row, 2.0);
    float col0 = floor(g.x / uCell - off);
    for (int dx = -1; dx <= 1; dx++) {
      float col = col0 + float(dx);
      ivec2 cr = ivec2(col, row);
      if (cr.x < 0 || cr.y < 0 || cr.x >= size.x || cr.y >= size.y) continue;
      vec4 s = texelFetch(uCells, cr, 0);
      if (s.g < 0.5) continue;
      vec2 c = vec2((col + 0.5 + off) * uCell, (row + 0.5) * rowH.y);
      float tone = pow(s.r, uContrast);
      float ink = uDark > 0.5 ? tone : 1.0 - tone;     // light paper: dots are the shadow
      if (s.b > 0.5 && uHasAccent > 0.5) ink = mix(0.3, 0.72, ink); // the accent part stays a mid tone: visible in light, never a solid patch
      // print in: dots grow from the centre out, with a little grain
      vec2 rel = (c - uHalf) / min(uRes.x, uRes.y);
      float start = length(rel) * 0.9 + hash(vec2(col, row)) * 0.25;
      float grow = smoothstep(start, start + 0.3, uDraw * 1.45);
      float r = uCell * 0.58 * uDot * sqrt(ink) * grow;
      r = max(r, 0.45 * uDpr * grow);                 // a fleck even in full light
      float d = length(g - c);
      float k = clamp(r - d + 0.5, 0.0, 1.0);
      if (k > cov) { cov = k; accW = s.b; }
    }
  }
  vec3 col = mix(uInk, uAccent, accW * uHasAccent);
  o = vec4(col * cov, cov);
}`;

function compile(gl, type, src) {
  const s = gl.createShader(type);
  gl.shaderSource(s, src);
  gl.compileShader(s);
  if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) {
    const log = gl.getShaderInfoLog(s);
    gl.deleteShader(s);
    throw new Error('halftone-3d shader: ' + log);
  }
  return s;
}
function link(gl, vs, fsSrc) {
  const fs = compile(gl, gl.FRAGMENT_SHADER, fsSrc);
  const p = gl.createProgram();
  gl.attachShader(p, vs); gl.attachShader(p, fs); gl.linkProgram(p);
  gl.deleteShader(fs);
  if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error('halftone-3d link: ' + gl.getProgramInfoLog(p));
  return p;
}
const uniforms = (gl, p, names) => Object.fromEntries(names.map(n => [n, gl.getUniformLocation(p, n)]));

export function mount(host, options = {}) {
  const o = { ...DEFAULTS, ...options };
  const reduce = typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches;
  const canvas = document.createElement('canvas');
  canvas.setAttribute('aria-hidden', 'true');
  canvas.style.cssText = 'display:block;width:100%;height:100%;touch-action:pan-y;';
  host.appendChild(canvas);
  const gl = canvas.getContext('webgl2', { premultipliedAlpha: true, alpha: true, antialias: false, preserveDrawingBuffer: true });
  if (!gl) { canvas.remove(); throw new Error('halftone-3d needs WebGL2'); }
  gl.bindVertexArray(gl.createVertexArray());
  const vs = compile(gl, gl.VERTEX_SHADER, VERT);

  // text textures
  const texA = gl.createTexture(), texB = gl.createTexture();
  const empty = { halfW: 1, halfH: 1, depth: 0.2 };
  let txA = empty, txB = empty;
  const uploadText = (tex, f) => {
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.R16F, f.w, f.h, 0, gl.RED, gl.FLOAT, f.field);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  };
  for (const t of [texA, texB]) uploadText(t, { w: 1, h: 1, field: new Float32Array([1]) });

  // cell buffer
  const cellTex = gl.createTexture();
  const fbo = gl.createFramebuffer();
  let cols = 0, rows = 0;
  const sizeCells = () => {
    const c = o.cell * dpr;
    const diag = Math.hypot(canvas.width, canvas.height);
    cols = Math.ceil(diag / c) + 6; rows = Math.ceil(diag / (c * 0.866)) + 6;
    // grid covers the canvas diagonal so any screen angle is filled
    gl.bindTexture(gl.TEXTURE_2D, cellTex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, cols, rows, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
    gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, cellTex, 0);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  };

  const figureOf = (shape, formula, accentFormula) => {
    if (formula) return { name: 'formula', glsl: formula, accent: accentFormula };
    if (shape && typeof shape === 'object') return { name: shape.name || 'custom', ...shape };
    return resolveShape(shape);
  };
  const parts = (fig, slot) => ({
    body: fig.text != null ? textBody(slot) : fig.glsl,
    accent: fig.accent || 'return 0.0;'
  });

  const dotProg = link(gl, vs, DOT);
  const UD = uniforms(gl, dotProg, ['uRes', 'uHalf', 'uCell', 'uAngle', 'uDot', 'uDark', 'uDraw', 'uContrast', 'uHasAccent', 'uDpr', 'uInk', 'uAccent', 'uCells']);
  let cellProg = null, UC = {};
  const build = (a, b) => {
    const p = link(gl, vs, cellShader(parts(a, 'A'), parts(b, 'B')));
    if (cellProg) gl.deleteProgram(cellProg);
    cellProg = p;
    UC = uniforms(gl, p, ['uRes', 'uHalf', 'uCell', 'uAngle', 'uRot', 'uMorph', 'uTexA', 'uTexB', 'uTxA', 'uTxB']);
  };
  const loadFigure = (fig, slot) => {
    if (fig.text == null) return;
    const f = textField(fig.text, o.font);
    uploadText(slot === 'A' ? texA : texB, f);
    if (slot === 'A') txA = f; else txB = f;
  };

  let cur = figureOf(o.shape, o.formula, o.accentFormula);
  loadFigure(cur, 'A');
  build(cur, cur);

  const now = () => performance.now() / 1000;
  const state = { born: now(), morphFrom: 0, next: null, yaw: 0.6, dragYaw: 0, dragPitch: 0, alive: true, visible: true };

  let dpr = 1;
  const resize = () => {
    dpr = Math.min(o.maxDpr, window.devicePixelRatio || 1);
    const r = host.getBoundingClientRect();
    canvas.width = Math.max(1, Math.round(r.width * dpr));
    canvas.height = Math.max(1, Math.round(r.height * dpr));
    sizeCells();
    draw();
  };
  const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(resize) : null;
  ro && ro.observe(host);
  const io = typeof IntersectionObserver !== 'undefined' ? new IntersectionObserver(es => { state.visible = es[0].isIntersecting; }) : null;
  io && io.observe(host);

  let drag = null;
  const onDown = e => { if (!o.interactive) return; drag = { x: e.clientX, y: e.clientY, yaw: state.dragYaw, pitch: state.dragPitch }; canvas.setPointerCapture(e.pointerId); };
  const onMove = e => { if (!drag) return; state.dragYaw = drag.yaw + (e.clientX - drag.x) * 0.01; state.dragPitch = Math.max(-0.6, Math.min(0.6, drag.pitch + (e.clientY - drag.y) * 0.006)); };
  const onUp = () => { drag = null; };
  canvas.addEventListener('pointerdown', onDown);
  canvas.addEventListener('pointermove', onMove);
  canvas.addEventListener('pointerup', onUp);
  canvas.addEventListener('pointercancel', onUp);

  const ease = u => (u < 0.5 ? 4 * u * u * u : 1 - Math.pow(-2 * u + 2, 3) / 2);
  let last = now();

  function draw() {
    if (!cellProg || !cols) return;
    const t = now();
    const dt = Math.min(0.1, t - last); last = t;
    const fig = state.next || cur;
    const motion = o.motion || fig.motion || (fig.text != null ? 'sway' : 'spin');
    if (!reduce && !drag) {
      if (motion === 'spin') state.yaw += o.speed * dt;
      if (motion === 'sway') state.yaw = 0.35 * Math.sin((t - state.born) * 0.6);
      state.dragPitch *= Math.pow(0.1, dt);
    }
    if (motion !== 'spin' && !drag) state.dragYaw *= Math.pow(0.1, dt);
    const yaw = (motion === 'still' ? (fig.text != null ? 0.22 : 0.6) : state.yaw) + state.dragYaw;
    const pitch = (fig.text != null && options.tilt == null ? 0.08 : o.tilt) + state.dragPitch;
    const cy = Math.cos(yaw), sy = Math.sin(yaw), cp = Math.cos(pitch), sp = Math.sin(pitch);
    const M = [cy, 0, sy, sp * sy, cp, -sp * cy, -cp * sy, sp, cp * cy];
    const W = [M[0], M[3], M[6], M[1], M[4], M[7], M[2], M[5], M[8]];

    let morph = 0;
    if (state.next) {
      const u = o.morph > 0 && !reduce ? (t - state.morphFrom) / o.morph : 1;
      morph = ease(Math.min(1, u));
      if (u >= 1) {
        cur = state.next; state.next = null; morph = 0;
        if (cur.text != null) { uploadText(texA, txB); txA = txB; }
        build(cur, cur);
      }
    }
    const drawP = reduce || o.drawIn <= 0 ? 1 : Math.min(1, (t - state.born) / o.drawIn);
    const ground = rgb(o.ground);
    const dark = luminance(ground) < 0.5;
    const ink = o.ink ? rgb(o.ink) : dark ? [0.95, 0.93, 0.89] : [0.1, 0.095, 0.09];
    const cellPx = o.cell * dpr;

    // pass 1: light every cell
    gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
    gl.viewport(0, 0, cols, rows);
    gl.useProgram(cellProg);
    gl.uniform2f(UC.uRes, canvas.width, canvas.height);
    gl.uniform1f(UC.uCell, cellPx);
    gl.uniform2f(UC.uHalf, cols * cellPx * 0.5, rows * cellPx * 0.8660254 * 0.5);
    gl.uniform1f(UC.uAngle, o.angle);
    gl.uniformMatrix3fv(UC.uRot, true, W);
    gl.uniform1f(UC.uMorph, morph);
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, texA); gl.uniform1i(UC.uTexA, 0);
    gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, texB); gl.uniform1i(UC.uTexB, 1);
    gl.uniform4f(UC.uTxA, txA.halfW, txA.halfH, txA.depth, 0);
    gl.uniform4f(UC.uTxB, txB.halfW, txB.halfH, txB.depth, 0);
    gl.drawArrays(gl.TRIANGLES, 0, 3);

    // pass 2: print the dots
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, canvas.width, canvas.height);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.useProgram(dotProg);
    gl.uniform2f(UD.uRes, canvas.width, canvas.height);
    gl.uniform1f(UD.uCell, cellPx);
    gl.uniform2f(UD.uHalf, cols * cellPx * 0.5, rows * cellPx * 0.8660254 * 0.5);
    gl.uniform1f(UD.uAngle, o.angle);
    gl.uniform1f(UD.uDot, o.dot);
    gl.uniform1f(UD.uDark, dark ? 1 : 0);
    gl.uniform1f(UD.uDraw, drawP);
    gl.uniform1f(UD.uContrast, o.contrast);
    gl.uniform1f(UD.uHasAccent, o.accent ? 1 : 0);
    gl.uniform1f(UD.uDpr, dpr);
    gl.uniform3fv(UD.uInk, ink);
    gl.uniform3fv(UD.uAccent, o.accent ? rgb(o.accent) : ink);
    gl.activeTexture(gl.TEXTURE2); gl.bindTexture(gl.TEXTURE_2D, cellTex); gl.uniform1i(UD.uCells, 2);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }

  let raf = 0;
  const loop = () => {
    if (!state.alive) return;
    if (state.visible) draw();
    raf = requestAnimationFrame(loop);
  };
  resize();
  raf = requestAnimationFrame(loop);

  return {
    canvas,
    /** Change the figure; morphs from the current one. */
    set(shape, formula = null, accentFormula = null) {
      const next = figureOf(shape, formula, accentFormula);
      if (state.next) { cur = state.next; if (cur.text != null) { uploadText(texA, txB); txA = txB; } }
      loadFigure(next, 'B');
      build(cur, next);
      state.next = next;
      state.morphFrom = now();
      draw();
    },
    /** Change options (cell, colours, motion...). */
    update(opts) {
      Object.assign(o, opts);
      if ('cell' in opts) sizeCells();
      if ('drawIn' in opts) state.born = now();
      draw();
    },
    /** Print the figure in again. */
    replay() { state.born = now(); draw(); },
    /** Draw one frame now (for screenshots from hidden tabs). */
    render: draw,
    destroy() {
      state.alive = false;
      cancelAnimationFrame(raf);
      ro && ro.disconnect(); io && io.disconnect();
      gl.getExtension('WEBGL_lose_context')?.loseContext();
      canvas.remove();
    }
  };
}
