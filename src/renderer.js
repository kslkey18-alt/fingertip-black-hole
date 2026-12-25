/* ---------- 渲染器：追踪（慢，只在视角变时重算）→ 上色（每帧）→ 光晕 → 屏幕 ---------- */
class Renderer {
  constructor(gl) {
    this.gl = gl; const hf = gl.getExtension('EXT_color_buffer_float') || gl.getExtension('EXT_color_buffer_half_float'); gl.getExtension('OES_texture_float_linear');
    this.hdr = !!hf && this.canRender();
    const H = this.hdr ? '#define HDR_OUT(c) (c)\n#define HDR_IN(c) (c)\n#define HDR_MAX 600.\n' : '#define HDR_OUT(c) sqrt((c)/((c)+2.))\n#define HDR_IN(v) (2.*(v)*(v)/(1.004-(v)*(v)))\n#define HDR_MAX 300.\n';
    const fix = (s, d = '') => s.replace('#version 300 es\n', '#version 300 es\n' + d);
    this.p = { trace: this.program(fix(TRACE, '#define MAXN 220\n')), noise: this.program(NOISE), sky: this.program(SKY), shade: this.program(fix(SHADE, H)),
      down: this.program(fix(DOWN, H)), up: this.program(fix(UP, H)), blur: this.program(fix(BLUR, H)), final: this.program(fix(FINAL, H), fix(VS_EXPOSE, H)) };
    this.vao = gl.createVertexArray(); gl.bindVertexArray(this.vao); this.levels = []; this.lo = null; this.hi = null; this.row = 0; this.key = ''; this.hiKey = ''; this.w = this.h = 0; this.spin = -1;
    this.bakeNoise(); this.bakeSky(); this.bakeBody();
  }
  canRender() { const g = this.gl, t = this.tex(4, 4, g.RGBA16F), f = this.fbo([t]), ok = g.checkFramebufferStatus(g.FRAMEBUFFER) === g.FRAMEBUFFER_COMPLETE; g.deleteFramebuffer(f); g.deleteTexture(t); return ok; }
  program(fs, vs = VS) {
    const g = this.gl, p = g.createProgram();
    for (const [t, s] of [[g.VERTEX_SHADER, vs], [g.FRAGMENT_SHADER, fs]]) {
      const h = g.createShader(t); g.shaderSource(h, s); g.compileShader(h);
      if (!g.getShaderParameter(h, g.COMPILE_STATUS) && !g.isContextLost()) throw Error('shader: ' + g.getShaderInfoLog(h)); g.attachShader(p, h);
    }
    g.linkProgram(p); if (!g.getProgramParameter(p, g.LINK_STATUS) && !g.isContextLost()) throw Error('link: ' + g.getProgramInfoLog(p));
    const u = {}, n = g.getProgramParameter(p, g.ACTIVE_UNIFORMS); for (let i = 0; i < n; i++) { const a = g.getActiveUniform(p, i), k = a.name.replace('[0]', ''); u[k] = g.getUniformLocation(p, a.name); }
    return { p, u };
  }
  tex(w, h, fmt, filter, levels = 1) {
    const g = this.gl, t = g.createTexture(), f = filter ?? g.NEAREST; g.bindTexture(g.TEXTURE_2D, t); g.texStorage2D(g.TEXTURE_2D, levels, fmt, w, h);
    g.texParameteri(g.TEXTURE_2D, g.TEXTURE_MIN_FILTER, levels > 1 ? g.LINEAR_MIPMAP_LINEAR : f); g.texParameteri(g.TEXTURE_2D, g.TEXTURE_MAG_FILTER, f);
    g.texParameteri(g.TEXTURE_2D, g.TEXTURE_WRAP_S, g.CLAMP_TO_EDGE); g.texParameteri(g.TEXTURE_2D, g.TEXTURE_WRAP_T, g.CLAMP_TO_EDGE); return t;
  }
  fbo(ts, target) {
    const g = this.gl, f = g.createFramebuffer(); g.bindFramebuffer(g.FRAMEBUFFER, f);
    ts.forEach((t, i) => g.framebufferTexture2D(g.FRAMEBUFFER, g.COLOR_ATTACHMENT0 + i, target ?? g.TEXTURE_2D, t, 0)); if (ts.length > 1) g.drawBuffers(ts.map((_, i) => g.COLOR_ATTACHMENT0 + i)); return f;
  }
  target(w, h) { const g = this.gl, t = this.tex(w, h, this.hdr ? g.RGBA16F : g.RGBA8, g.LINEAR); return { t, f: this.fbo([t]), w, h }; }
  gbuf(w, h) { const g = this.gl, a = this.tex(w, h, g.RGBA32UI), b = this.tex(w, h, g.RGBA32UI); return { a, b, f: this.fbo([a, b]), w, h, uw: w, uh: h }; }
  free(o) { if (!o) return; this.free(o.up); const g = this.gl; g.deleteFramebuffer(o.f); for (const k of ['t', 'a', 'b']) if (o[k]) g.deleteTexture(o[k]); }
  use(p) { this.gl.useProgram(p.p); return p.u; }
  bind(i, t, u, target) { const g = this.gl; g.activeTexture(g.TEXTURE0 + i); g.bindTexture(target ?? g.TEXTURE_2D, t); if (u !== undefined) g.uniform1i(u, i); }
  draw(f, w, h) { const g = this.gl; g.bindFramebuffer(g.FRAMEBUFFER, f); g.viewport(0, 0, w, h); g.drawArrays(g.TRIANGLES, 0, 3); }

  bakeNoise() {
    const g = this.gl, n = 512; this.noise = this.tex(n, n, g.RGBA8, g.LINEAR, 10); const f = this.fbo([this.noise]), u = this.use(this.p.noise);
    g.uniform2f(u.uSize, n, n); this.draw(f, n, n); g.deleteFramebuffer(f); g.bindTexture(g.TEXTURE_2D, this.noise);
    g.texParameteri(g.TEXTURE_2D, g.TEXTURE_WRAP_S, g.REPEAT); g.texParameteri(g.TEXTURE_2D, g.TEXTURE_WRAP_T, g.REPEAT); g.generateMipmap(g.TEXTURE_2D);
  }
  bakeSky() {
    const g = this.gl, n = 384, C = g.TEXTURE_CUBE_MAP; this.sky = g.createTexture(); g.bindTexture(C, this.sky); g.texStorage2D(C, 9, g.RGBA8, n, n);
    g.texParameteri(C, g.TEXTURE_MIN_FILTER, g.LINEAR_MIPMAP_LINEAR); g.texParameteri(C, g.TEXTURE_MAG_FILTER, g.LINEAR); g.texParameteri(C, g.TEXTURE_WRAP_S, g.CLAMP_TO_EDGE); g.texParameteri(C, g.TEXTURE_WRAP_T, g.CLAMP_TO_EDGE);
    const u = this.use(this.p.sky); g.uniform2f(u.uSize, n, n);
    const M = [[0, 0, -1, 0, -1, 0, 1, 0, 0], [0, 0, 1, 0, -1, 0, -1, 0, 0], [1, 0, 0, 0, 0, 1, 0, 1, 0], [1, 0, 0, 0, 0, -1, 0, -1, 0], [1, 0, 0, 0, -1, 0, 0, 0, 1], [-1, 0, 0, 0, -1, 0, 0, 0, -1]];
    M.forEach((m, i) => { const f = g.createFramebuffer(); g.bindFramebuffer(g.FRAMEBUFFER, f); g.framebufferTexture2D(g.FRAMEBUFFER, g.COLOR_ATTACHMENT0, g.TEXTURE_CUBE_MAP_POSITIVE_X + i, this.sky, 0); g.uniformMatrix3fv(u.uFace, false, m); this.draw(f, n, n); g.deleteFramebuffer(f); });
    g.bindTexture(C, this.sky); g.generateMipmap(C);
  }
  /* 黑体颜色：普朗克谱乘 CIE 1931 配色函数（Wyman 等人的解析近似），只取色度，亮度另由 T⁴ 决定 */
  static bodyRGB(T) {
    const G = (x, m, a, b) => Math.exp(-0.5 * ((x - m) / (x < m ? a : b)) ** 2); let X = 0, Y = 0, Z = 0;
    for (let l = 380; l <= 780; l += 5) {
      const B = l ** -5 / (Math.exp(1.4388e7 / (l * T)) - 1) * 1e15;
      X += B * (1.056 * G(l, 599.8, 37.9, 31) + 0.362 * G(l, 442, 16, 26.7) - 0.065 * G(l, 501.1, 20.4, 26.2)); Y += B * (0.821 * G(l, 568.8, 46.9, 40.5) + 0.286 * G(l, 530.9, 16.3, 31.1)); Z += B * (1.217 * G(l, 437, 11.8, 36) + 0.681 * G(l, 459, 26, 13.8));
    }
    const c = [3.2406 * X - 1.5372 * Y - 0.4986 * Z, -0.9689 * X + 1.8758 * Y + 0.0415 * Z, 0.0557 * X - 0.204 * Y + 1.057 * Z].map(v => Math.max(v, 0)), m = Math.max(...c); return c.map(v => v / m);
  }
  table(rows) { const g = this.gl, n = rows.length, t = g.createTexture(), d = new Float32Array(n * 4); rows.forEach((r, i) => d.set(r, i * 4)); g.bindTexture(g.TEXTURE_2D, t); g.texImage2D(g.TEXTURE_2D, 0, g.RGBA16F, n, 1, 0, g.RGBA, g.FLOAT, d);
    for (const [k, v] of [['MIN_FILTER', 'LINEAR'], ['MAG_FILTER', 'LINEAR'], ['WRAP_S', 'CLAMP_TO_EDGE'], ['WRAP_T', 'CLAMP_TO_EDGE']]) g.texParameteri(g.TEXTURE_2D, g['TEXTURE_' + k], g[v]); return t; }
  bakeBody() { this.body = this.table(Array.from({ length: 256 }, (_, i) => [...Renderer.bodyRGB(2 ** (9.5 + 6.5 * (i + .5) / 256)), 1])); }
  setSpin(a) {
    if (a === this.spin) return; this.spin = a; this.rin = Kerr.isco(a); this.rout = Renderer.ROUT; const ui = 1 / this.rin, uo = 1 / this.rout, v = Array.from({ length: 512 }, (_, i) => Kerr.flux(1 / (uo + (ui - uo) * (i + .5) / 512), a) ** .25), m = Math.max(...v);
    if (this.curve) this.gl.deleteTexture(this.curve); this.curve = this.table(v.map(x => [x / m, 0, 0, 1]));
  }
  resize(w, h) {
    if (w === this.w && h === this.h) return; this.w = w; this.h = h; [this.lo, this.hi, this.main, this.e1, this.e2, ...this.levels].forEach(o => this.free(o));
    this.lo = this.gbuf(w, h); this.hi = this.gbuf(w + 1, h + 1); this.main = this.target(w, h); this.levels = []; this.key = this.hiKey = '';
    for (let i = 0, a = w, b = h; i < 7 && Math.min(a, b) > 6; i++) { a = Math.max(a >> 1, 2); b = Math.max(b >> 1, 2); this.levels.push(this.target(a, b)); if (i < 5) this.levels[i].up = this.target(a, b); }
    const q = this.levels[Math.min(2, this.levels.length - 1)]; this.e1 = this.target(q.w, q.h); this.e2 = this.target(q.w, q.h);
  }
  camera(u, V) {
    const g = this.gl, f = V.f; g.uniform1f(u.uA, f.a); g.uniform4f(u.uPos, f.r, f.s, f.m, f.rho); g.uniform4f(u.uGeo, f.h, f.al, V.cap, this.rin); g.uniformMatrix4fv(u.uTet, false, V.tet); g.uniform4f(u.uView, V.fx, V.fy, V.ox || 0, V.oy || 0);
    this.bind(6, this.curve, u.tCurve); this.bind(7, this.body, u.tBody); g.uniform4f(u.uDisk, this.rout, V.temp, V.gain, V.shift); g.uniform1f(u.uSeen, V.seen);
  }
  trace(V, buf, w, h, y0, y1, step, ss, off = 0) {
    const g = this.gl, u = this.use(this.p.trace); this.camera(u, V); g.uniform4f(u.uRect, w, h, step, ss); g.uniform2f(u.uHole, V.hole[0], V.hole[1]); g.uniform1f(u.uOff, off); buf.uw = w; buf.uh = h; buf.off = off;
    g.enable(g.SCISSOR_TEST); g.scissor(0, y0, w + 1, y1 - y0); this.draw(buf.f, off ? w + 1 : w, off ? h + 1 : h); g.disable(g.SCISSOR_TEST);
  }
  /* 一帧。budget：这一帧最多追多少条光线 */
  frame(V, budget) {
    const g = this.gl; this.setSpin(V.f.a); const key = V.key, W = this.w, H = this.h; let src = this.lo, traced = 0;
    if (this.hiKey === key) src = this.hi;
    else {
      if (this.key !== key) { const s = Math.min(1, Math.sqrt(budget / (W * H))), w = Math.max(16, Math.round(W * s)), h = Math.max(16, Math.round(H * s)); this.trace(V, this.lo, w, h, 0, h, .2, 8); traced = w * h; this.key = key; this.row = 0; this.partial = key; if (s === 1 && !V.refine) this.hiKey = ''; }
      else if (V.refine !== false) {                                                    // 视角没变：把全分辨率版本分批追完
        const n = Math.max(4, Math.floor(budget / W)), y1 = Math.min(H + 1, this.row + n); this.trace(V, this.hi, W, H, this.row, y1, .15, 24, -.5); traced = (y1 - this.row) * W; this.row = y1; if (y1 > H) { this.hiKey = key; src = this.hi; }
      }
    }
    let u = this.use(this.p.shade); this.camera(u, V); this.bind(0, src.a, u.g0); this.bind(1, src.b, u.g1); this.bind(2, this.noise, u.tNoise); this.bind(3, this.sky, u.tSky, g.TEXTURE_CUBE_MAP);
    g.uniform4f(u.uRect, W, H, src.uw, src.uh); g.uniform4f(u.uNow, V.phi, V.time, V.stars, 4 * V.fx * V.fy / (W * H)); g.uniform4fv(u.uSpot, V.spots); g.uniform1f(u.uGrid, V.grid || 0); g.uniform1f(u.uOff, src.off); this.draw(this.main.f, W, H);
    let s = this.main; u = this.use(this.p.down); this.levels.forEach((L, i) => { this.bind(0, s.t, u.t); g.uniform2f(u.uPx, 1 / s.w, 1 / s.h); g.uniform2f(u.uSize, L.w, L.h); g.uniform1f(u.uFirst, i ? 0 : 1); this.draw(L.f, L.w, L.h); s = L; });
    u = this.use(this.p.up); let top = this.levels[Math.min(5, this.levels.length - 1)]; for (let i = Math.min(4, this.levels.length - 2); i >= 0; i--) { const L = this.levels[i], T = L.up; this.bind(0, top.t, u.t); this.bind(1, L.t, u.b); g.uniform2f(u.uPx, .5 / top.w, .5 / top.h); g.uniform2f(u.uSize, L.w, L.h); g.uniform1f(u.uMix, .72); this.draw(T.f, L.w, L.h); top = T; }
    if (V.scope > 0) { u = this.use(this.p.blur); const q = this.levels[Math.min(2, this.levels.length - 1)]; [[q, this.e1, 1, 0], [this.e1, this.e2, 0, 1]].forEach(([a, b, x, y]) => { this.bind(0, a.t, u.t); g.uniform2f(u.uDir, x / b.w, y / b.h); g.uniform2f(u.uSize, b.w, b.h); g.uniform1f(u.uSig, V.sigma / 8); this.draw(b.f, b.w, b.h); }); }
    u = this.use(this.p.final); this.bind(0, this.main.t, u.t); this.bind(1, top.t, u.b); this.bind(2, this.e2.t, u.e); this.bind(3, this.levels[this.levels.length - 1].t, u.uTiny); g.uniform2f(u.uSize, W, H); g.uniform4f(u.uFx, V.bloom, V.expo, V.scope, V.fade); g.uniform2f(u.uSeed, (V.time * 37.7) % 61, (V.time * 91.3) % 67); this.draw(null, W, H);
    return traced;
  }
}
Renderer.ROUT = 19;
/* 把镜头状态变成着色器要的数：C = {a,r,th,phi, k?:标架速度, yaw,pitch,roll, focal} */
function makeView(C, aspect) {
  const f = Frame.make(C.a, C.r, C.th), M = Frame.boost(C.k || Frame.hover(f)), cy = Math.cos(C.yaw || 0), sy = Math.sin(C.yaw || 0), cp = Math.cos(C.pitch || 0), sp = Math.sin(C.pitch || 0), cr = Math.cos(C.roll || 0), sr = Math.sin(C.roll || 0);
  const mix = (a, x, b, y) => a.map((v, i) => v * x + b[i] * y); let R = [0, 0, 1], U = [0, -1, 0], F = [-1, 0, 0];     // 右 = φ̂，上 = −θ̂，前 = −r̂
  [F, R] = [mix(F, cy, R, sy), mix(R, cy, F, -sy)]; [F, U] = [mix(F, cp, U, sp), mix(U, cp, F, -sp)]; [R, U] = [mix(R, cr, U, sr), mix(U, cr, R, -sr)];
  const col = v => [0, 1, 2, 3].map(i => v[0] * M[1][i] + v[1] * M[2][i] + v[2] * M[3][i]), tet = [...M[0], ...col(R), ...col(U), ...col(F)];
  const t = C.half, fx = aspect < 1 ? t : t * aspect, fy = aspect < 1 ? t / aspect : t; const rc = Kerr.photon(C.a), z = -F[0] || 1e-3, hole = [.5 + .5 * (-R[0] / z - (C.ox || 0)) / fx, .5 + .5 * (-U[0] / z - (C.oy || 0)) / fy];   // 朝 −r̂ 看就是洞心
  return { f, tet, fx, fy, hole, ox: C.ox || 0, oy: C.oy || 0, cap: 1 / rc, key: [C.a, C.r, C.th, ...tet, fx, fy, C.ox || 0, C.oy || 0].map(v => v.toFixed(5)).join() };
}
/* 屏幕上一点对应的光线（CPU 双精度版），供点按、标注和自检使用 */
function pixelRay(V, x, y) {                                                            // x, y ∈ [0,1]，y 向上
  const d = [(2 * x - 1) * V.fx + (V.ox || 0), (2 * y - 1) * V.fy + (V.oy || 0), 1], l = Math.hypot(...d), t = V.tet;
  const k = [0, 1, 2, 3].map(i => t[i] - (d[0] * t[4 + i] + d[1] * t[8 + i] + d[2] * t[12 + i]) / l); return Geo.start(V.f, k);
}
