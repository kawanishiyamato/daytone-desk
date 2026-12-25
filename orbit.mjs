// 中央の輪。WebGLで描く立体で、光る目盛りが残りの分、金属の玉が秒を示す。
// WebGLが使えないときは、これまでの平面の絵（orbit-flat.mjs）に切り替える。
const canvas = document.getElementById("orbit");
const gl = canvas.getContext("webgl", {alpha:true, antialias:true, premultipliedAlpha:true, powerPreference:"low-power"});
const reduced = matchMedia("(prefers-reduced-motion: reduce)");
const tau = Math.PI * 2;

const common = `
precision highp float;
uniform mat3 uTurn; uniform vec2 uFit; uniform float uDepth;
varying vec3 vPos; varying vec3 vNormal; varying vec3 vData;
void place(vec3 p, vec3 n) {
  vPos = uTurn * p; vNormal = uTurn * n;
  float w = (4.6 - vPos.z) / 4.6;
  gl_Position = vec4(vPos.xy * uFit, -vPos.z * .3 * w, w);
}`;
const ringVertex = common + `
attribute vec2 aAt; uniform float uPhase;
vec3 surface(float u, float v) {
  float flute = cos(9. * v + 7. * u + uPhase * 2.);
  float tube = .122 * (1. + .075 * flute);
  float r = .945 + tube * cos(v);
  return vec3(r * cos(u), r * sin(u), tube * sin(v));
}
void main() {
  float e = .004; vec3 p = surface(aAt.x, aAt.y);
  vec3 n = normalize(cross(surface(aAt.x + e, aAt.y) - p, surface(aAt.x, aAt.y + e) - p));
  vData = vec3(0., 0., 0.); place(p, n);
}`;
const solidVertex = common + `
attribute vec3 aPos; attribute vec3 aNormal; attribute float aMark; uniform float uSecond;
void main() {
  vec3 p = aPos, n = aNormal;
  if (aMark < 0.) { float a = 1.5707963 - uSecond; p += vec3(cos(a) * .752, sin(a) * .752, .02); }
  vData = vec3(aMark < 0. ? 2. : 1., aMark, 0.); place(p, n);
}`;
const solidFragment = `
precision highp float;
uniform float uLeft;
varying vec3 vPos; varying vec3 vNormal; varying vec3 vData;
vec3 studio(vec3 d) {
  vec3 c = mix(vec3(.018,.024,.03), vec3(.15,.18,.205), smoothstep(-.7, 1., d.y));
  c += vec3(1.25,1.22,1.16) * smoothstep(.80, .93, dot(d, normalize(vec3(-.55,.70,.46))));
  c += vec3(.36,.62,.74) * smoothstep(.20, .02, abs(d.x - .74)) * smoothstep(-.75, .1, d.y);
  c += vec3(.20,.17,.14) * smoothstep(.16, .0, abs(d.y + .52));
  return c;
}
void main() {
  vec3 n = normalize(vNormal), v = normalize(vec3(0., 0., 4.6) - vPos), l = normalize(vec3(-.55, .70, .62));
  float edge = pow(1. - max(dot(n, v), 0.), 4.);
  vec3 mirror = studio(reflect(-v, n)), c;
  float light = max(dot(n, l), 0.);
  if (vData.x < .5) {
    c = vec3(.045,.055,.063) * (.35 + light) + mirror * (.62 + .9 * edge);
  } else if (vData.x < 1.5) {
    float on = step(vData.y + .5, uLeft);
    vec3 off = vec3(.10,.12,.135) * (.35 + light) + mirror * .22;
    vec3 lit = vec3(.50,.84,.95) * (.55 + .5 * light) + vec3(.22,.26,.28) * max(n.z, 0.) + mirror * .15;
    c = mix(off, lit, on);
  } else {
    c = vec3(.30,.31,.32) * light + mirror * 1.15 + edge * .3;
  }
  c = c / (1. + max(max(c.r, c.g), c.b) * .22);
  gl_FragColor = vec4(pow(c, vec3(.80)), 1.);
}`;
const floorVertex = common + `
attribute vec2 aFlat;
void main() { vData = vec3(aFlat, 0.); place(vec3(aFlat, -.17), vec3(0., 0., 1.)); }`;
const floorFragment = `
precision highp float;
uniform float uLeft; varying vec3 vPos; varying vec3 vNormal; varying vec3 vData;
void main() {
  vec2 p = vData.xy;
  float ring = abs(length(p - vec2(.075, -.115)) - .945);
  float shade = .74 * (1. - smoothstep(.02, .27, ring));
  shade = max(shade, .42 * (1. - smoothstep(.55, .95, length(p))));
  float r = length(p), turn = mod(1.5707963 - atan(p.y, p.x), 6.2831853) / 6.2831853 * 60.;
  float end = smoothstep(uLeft + 1., uLeft - .5, turn) * smoothstep(-1., .5, turn + step(59.5, uLeft));
  float glow = .34 * exp(-pow((r - .64) / .105, 2.)) * end * step(.5, uLeft);
  gl_FragColor = vec4(vec3(.47,.83,.96) * glow, max(shade, glow * .4));
}`;

let ring, solids, floorPlane, phase = 0, frame = 0, last = 0, visible = true;
const aim = {x:0, y:0}, look = {x:0, y:0};

function program(vertex, fragment) {
  const p = gl.createProgram();
  for (const [type, source] of [[gl.VERTEX_SHADER, vertex], [gl.FRAGMENT_SHADER, fragment]]) {
    const s = gl.createShader(type);
    gl.shaderSource(s, source); gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS) && !gl.isContextLost()) throw Error(gl.getShaderInfoLog(s));
    gl.attachShader(p, s);
  }
  gl.linkProgram(p);
  const at = {}; for (const name of ["uTurn","uFit","uPhase","uSecond","uLeft"]) at[name] = gl.getUniformLocation(p, name);
  return {p, at};
}
function part(prog, layout, data, index) {
  const size = layout.reduce((n, [, k]) => n + k, 0), vertices = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, vertices); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(data), gl.STATIC_DRAW);
  let elements = null;
  if (index) { elements = gl.createBuffer(); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, elements); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array(index), gl.STATIC_DRAW); }
  const slots = layout.map(([name, k]) => [gl.getAttribLocation(prog.p, name), k]);
  return {...prog, vertices, elements, slots, size, count:index ? index.length : data.length / size};
}
function build() {
  const mesh = [], faces = [], U = 288, V = 108;
  for (let i = 0; i <= U; i++) for (let j = 0; j <= V; j++) mesh.push(tau * i / U, tau * j / V);
  for (let i = 0; i < U; i++) for (let j = 0; j < V; j++) { const a = i * (V + 1) + j, b = a + V + 1; faces.push(a, b, a + 1, a + 1, b, b + 1); }
  ring = part(program(ringVertex, solidFragment), [["aAt", 2]], mesh, faces);

  const data = [];
  // 目盛り: 上の面を少し小さくした、角の落ちた棒
  for (let i = 0; i < 60; i++) {
    const a = Math.PI / 2 - tau * i / 60, major = i % 5 === 0, c = Math.cos(a), s = Math.sin(a);
    const r0 = major ? .588 : .612, r1 = .672, w = major ? .0125 : .0085, h = major ? .05 : .036, t = .72;
    const at = (r, side, z) => [r * c - side * s, r * s + side * c, z];
    const mid = (r0 + r1) / 2, top = r => mid + (r - mid) * .93;
    const low = [at(r0,-w,-.04), at(r1,-w,-.04), at(r1,w,-.04), at(r0,w,-.04)];
    const high = [at(top(r0),-w*t,h), at(top(r1),-w*t,h), at(top(r1),w*t,h), at(top(r0),w*t,h)];
    const quads = [high, ...[0,1,2,3].map(k => [low[k], low[(k + 1) % 4], high[(k + 1) % 4], high[k]])];
    for (const [A, B, C, D] of quads) {
      const e = B.map((x, k) => x - A[k]), f = D.map((x, k) => x - A[k]);
      const n = [e[1]*f[2]-e[2]*f[1], e[2]*f[0]-e[0]*f[2], e[0]*f[1]-e[1]*f[0]], len = Math.hypot(...n);
      for (const q of [A, B, C, A, C, D]) data.push(...q, ...n.map(x => x / len), i);
    }
  }
  const ball = (i, j) => { const a = tau * i / 28, b = Math.PI * j / 18, n = [Math.sin(b) * Math.cos(a), Math.sin(b) * Math.sin(a), Math.cos(b)]; data.push(...n.map(x => x * .038), ...n, -1); };
  for (let i = 0; i < 28; i++) for (let j = 0; j < 18; j++) for (const [x, y] of [[0,0],[1,0],[1,1],[0,0],[1,1],[0,1]]) ball(i + x, j + y);
  solids = part(program(solidVertex, solidFragment), [["aPos", 3], ["aNormal", 3], ["aMark", 1]], data);
  floorPlane = part(program(floorVertex, floorFragment), [["aFlat", 2]], [-1.5,-1.5, 1.5,-1.5, 1.5,1.5, -1.5,-1.5, 1.5,1.5, -1.5,1.5]);
  gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); gl.clearColor(0, 0, 0, 0);
}
function draw() {
  if (gl.isContextLost() || !canvas.width) return;
  const w = canvas.width, h = canvas.height, fit = Math.min(w, h) * .875;
  const tiltX = -.40 + .045 * Math.sin(phase * .31) - look.y * .20, tiltY = .13 * Math.sin(phase * .23) + look.x * .26;
  const cx = Math.cos(tiltX), sx = Math.sin(tiltX), cy = Math.cos(tiltY), sy = Math.sin(tiltY);
  const turn = [cy, sx * sy, -cx * sy, 0, cx, sx, sy, -sx * cy, cx * cy];
  const left = Math.min(60, Number(canvas.dataset.focusMarks ?? canvas.dataset.minutes) || 0);
  gl.viewport(0, 0, w, h); gl.depthMask(true); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
  for (const item of [floorPlane, ring, solids]) {
    item === floorPlane ? gl.disable(gl.DEPTH_TEST) : gl.enable(gl.DEPTH_TEST);
    gl.useProgram(item.p);
    gl.uniformMatrix3fv(item.at.uTurn, false, turn);
    gl.uniform2f(item.at.uFit, fit / w, fit / h);
    gl.uniform1f(item.at.uPhase, phase);
    gl.uniform1f(item.at.uSecond, (Date.now() % 60000) / 60000 * tau);
    gl.uniform1f(item.at.uLeft, left);
    gl.bindBuffer(gl.ARRAY_BUFFER, item.vertices);
    for (let i = 0; i < 4; i++) gl.disableVertexAttribArray(i);
    let offset = 0;
    for (const [slot, k] of item.slots) { gl.enableVertexAttribArray(slot); gl.vertexAttribPointer(slot, k, gl.FLOAT, false, item.size * 4, offset * 4); offset += k; }
    if (item.elements) { gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, item.elements); gl.drawElements(gl.TRIANGLES, item.count, gl.UNSIGNED_SHORT, 0); }
    else gl.drawArrays(gl.TRIANGLES, 0, item.count);
  }
}
const moving = () => visible && !document.hidden && !reduced.matches;
function run(now) {
  frame = 0; if (!moving()) return;
  if (!last || now - last > 38) {
    phase += (last ? Math.min(now - last, 100) : 0) * .00042;
    look.x += (aim.x - look.x) * .12; look.y += (aim.y - look.y) * .12;
    draw(); last = now;
  }
  frame = requestAnimationFrame(run);
}
function resume() { cancelAnimationFrame(frame); last = 0; draw(); if (moving()) frame = requestAnimationFrame(run); }

let ready = false;
if (gl) try { build(); ready = true; } catch (error) { console.warn("3D表示を使えません", error); }
if (ready) {
  // マウスの方へ、輪が少しだけ傾く。壁紙版ではアプリがマウスの位置を伝える。
  window.deskPointer = (x, y) => { aim.x = Math.max(-1, Math.min(1, x / innerWidth * 2 - 1)); aim.y = Math.max(-1, Math.min(1, y / innerHeight * 2 - 1)); };
  addEventListener("pointermove", e => { if (e.pointerType === "mouse") deskPointer(e.clientX, e.clientY); });
  new ResizeObserver(() => { const r = canvas.getBoundingClientRect(), d = Math.min(devicePixelRatio || 1, 2); canvas.width = Math.round(r.width * d); canvas.height = Math.round(r.height * d); resume(); }).observe(canvas);
  new IntersectionObserver(([entry]) => { visible = entry.isIntersecting; resume(); }).observe(canvas);
  document.addEventListener("visibilitychange", resume); reduced.addEventListener("change", resume);
  canvas.addEventListener("countdownchange", () => { if (reduced.matches && visible && !document.hidden) draw(); });
  canvas.addEventListener("webglcontextlost", e => { e.preventDefault(); cancelAnimationFrame(frame); });
  canvas.addEventListener("webglcontextrestored", () => { build(); resume(); });
} else {
  if (gl) canvas.replaceWith(canvas.cloneNode());
  import("./orbit-flat.mjs");
}
