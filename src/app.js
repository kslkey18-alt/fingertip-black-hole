/* ---------- 界面 ---------- */
const $ = id => document.getElementById(id), DEG = Math.PI / 180, clamp = (x, a, b) => Math.min(b, Math.max(a, x)), lerp = (a, b, t) => a + (b - a) * t;
const canvas = $('view'), calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
const MSEC = 21.2, MKM = 6.35e6;                                                        // 银心黑洞（约 430 万倍太阳质量）的 GM/c³（秒）和 GM/c²（公里）
const BASE = .035;                                                                     // 画面重心略微上移，给下方按钮让位
const S = {                                                                             // 全部状态
  a: .9, r: 30, th: 80 * DEG, phi: .6, roll: -.42, half: .33, yaw: 0, pitch: 0, shift: BASE, side: 0,
  temp: 4500, rate: calm ? 0 : 6, disk: true, freq: true, grid: false, tags: false, scope: 0, seen: 1, shiftOn: 1, gridOn: 0, fade: 1,
  clock: 300, spots: [], next: 0, fall: null, drift: calm ? 0 : .012,
};
const VIEWS = {
  side: { name: '侧看', r: 30, th: 80 * DEG, roll: -.42, half: .33, note: '默认视角：盘几乎侧对着你，背面的光被抬到黑洞上方。' },
  edge: { name: '贴着盘面', r: 24, th: 88.5 * DEG, roll: 0, half: .4, note: '几乎和盘平齐。盘本身成了一条线，上下的拱全是被掰弯的光。' },
  top: { name: '俯视', r: 34, th: 12 * DEG, roll: 0, half: .5, note: '从正上方看，盘就是一张唱片，左右亮度也差不多了。' },
  near: { name: '贴近', r: 7, th: 76 * DEG, roll: -.25, half: .85, note: '停在 7 倍引力半径处。真要悬停在这里，发动机得拼命顶着。' },
  scope: { name: '望远镜', r: 60, th: 17 * DEG, roll: 1.2, half: .3, scope: 1, note: '倾角和模糊程度参照事件视界望远镜拍 M87 星系中心黑洞的那次观测。真实的发光气体更厚更乱，这里只比较看得多清楚。' },
};
let R = null, V = null, W = 0, H = 0, cssW = 1, cssH = 1, dead = false, tween = null, viewKey = '', stillFor = 0, dirtyTags = true, touched = false;

/* ----- 画质：看帧间隔升降档 ----- */
const LEVELS = [[.22e6, 26e3], [.36e6, 45e3], [.6e6, 80e3], [.95e6, 140e3], [1.5e6, 240e3], [2.4e6, 420e3]];
const Q = { lv: Math.min(innerWidth, innerHeight) < 600 ? 2 : 3, cap: 5, gaps: [], good: 0, raised: -1e9, capped: 0 };
function quality(gap, now) {
  if (gap > 1500) { Q.gaps.length = 0; return; } Q.gaps.push(gap); const n = Q.gaps.length; if (n < 24 && (n < 6 || Q.gaps.reduce((x, y) => x + y) < 1000)) return;
  const m = [...Q.gaps].sort((x, y) => x - y)[n >> 1]; Q.gaps.length = 0;
  if (m > 25 && Q.lv > 0) { if (now - Q.raised < 5000) { Q.cap = Q.lv - 1; Q.capped = now; } Q.lv -= m > 50 && Q.lv > 1 ? 2 : 1; Q.good = 0; layout(); }
  else if (m < 18.5) { if (Q.cap < 5 && now - Q.capped > 60000) { Q.cap++; Q.capped = now; } if (Q.lv < Q.cap && ++Q.good > 4) { Q.good = 0; Q.lv++; Q.raised = now; layout(); } } else Q.good = 0;
}
function layout() {
  const b = canvas.getBoundingClientRect(); cssW = b.width || innerWidth || 1; cssH = b.height || innerHeight || 1;
  const d = Math.min(devicePixelRatio || 1, 2.5), k = Math.min(1, Math.sqrt(LEVELS[Q.lv][0] / (cssW * cssH * d * d))), w = Math.max(32, Math.round(cssW * d * k)), h = Math.max(32, Math.round(cssH * d * k));
  if (w !== W || h !== H) { W = w; H = h; canvas.width = w; canvas.height = h; R && R.resize(w, h); } dirtyTags = true;
}

/* ----- 镜头 ----- */
function view() {
  const F = S.fall, aspect = cssW / cssH, fy = aspect < 1 ? S.half / aspect : S.half, C = { a: S.a, r: S.r, th: S.th, roll: S.roll, half: S.half, yaw: S.yaw, pitch: S.pitch, oy: -2 * S.shift * fy, ox: sheetSide() ? S.side * S.half * aspect : 0 };
  let phi = S.phi + Kerr.gphi(S.r, S.a), time = S.clock + S.r + 2 * Math.log(S.r);
  if (F && F.s) { const [, k] = Fall.frame(F.s); Object.assign(C, { r: F.s.r, th: F.s.th, k }); phi = F.phi0 + F.s.phi; time = F.T0 + F.s.T; }
  const v = makeView(C, aspect), spots = new Array(16).fill(0); S.spots.forEach((p, i) => spots.splice(i * 4, 4, p.r, p.phi, p.t0, p.on));
  const T = S.temp; return Object.assign(v, { phi, time, spots, temp: T, gain: 5.6 * Math.pow(4500 / T, 1.15), shift: S.shiftOn, seen: S.seen, stars: .6, grid: S.gridOn, bloom: .12, expo: 1, scope: S.scope, fade: S.fade,
    sigma: 5.26 / 2.355 / S.r * W / (2 * v.fx) });                                      // M87* 的 GM/c²D ≈ 3.8 微角秒，望远镜分辨率约 20 微角秒
}
const sheetSide = () => cssW >= 900 && !$('sheet').hidden;
function fly(to, sec, done) {
  const from = {}; for (const k in to) from[k] = S[k]; if (calm) sec = 0;
  tween = { from, to, t: 0, sec: sec || 1e-3, done };
}
function stepTween(dt) {
  if (!tween) return; tween.t = Math.min(1, tween.t + dt / tween.sec); const e = tween.t < .5 ? 4 * tween.t ** 3 : 1 - (-2 * tween.t + 2) ** 3 / 2;
  for (const k in tween.to) S[k] = k === 'r' ? Math.exp(lerp(Math.log(tween.from[k]), Math.log(tween.to[k]), e)) : lerp(tween.from[k], tween.to[k], e);
  if (tween.t >= 1) { const d = tween.done; tween = null; d && d(); }
}
const minR = () => Math.max(Kerr.horizon(S.a) * 1.35, 2.2);

/* ----- 手势 ----- */
const P = new Map(); let vel = [0, 0], downAt = 0, moved = 0, pinch = null;
function orbit(dx, dy) {                                                               // 画面跟着手指走
  if (S.fall) { S.yaw = clamp(S.yaw - dx / cssW * 2 * S.half * 1.3, -Math.PI, Math.PI); S.pitch = clamp(S.pitch + dy / cssW * 2 * S.half * 1.3, -1.5, 1.5); return; }
  const c = Math.cos(S.roll), s = Math.sin(S.roll), k = 2.6 / Math.min(cssW, cssH, 700), x = dx * c - dy * s, y = dx * s + dy * c;
  S.phi -= x * k; S.th = clamp(S.th - y * k, 2 * DEG, 178 * DEG);
}
function zoom(f) { if (S.fall) { S.half = clamp(S.half / f, .3, 1.6); return; } S.r = clamp(S.r / f, minR(), 90); if (S.scope) unscope(); }
function unscope() { if (S.scopeOn) { S.scopeOn = false; markViews(''); } }
const pinchState = () => { const [a, b] = [...P.values()]; return { d: Math.hypot(a.x - b.x, a.y - b.y), an: Math.atan2(b.y - a.y, b.x - a.x), x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }; };
canvas.addEventListener('pointerdown', e => {
  try { canvas.setPointerCapture(e.pointerId); } catch {} P.set(e.pointerId, { x: e.clientX, y: e.clientY }); if (P.size === 1) { downAt = performance.now(); moved = 0; } else moved = 99;
  vel = [0, 0]; pinch = P.size === 2 ? pinchState() : null; if (!S.fall) tween = null; closePanels();
});
canvas.addEventListener('pointermove', e => {
  const p = P.get(e.pointerId); if (!p) return; const dx = e.clientX - p.x, dy = e.clientY - p.y;
  if (P.size === 1) { moved += Math.hypot(dx, dy); if (moved > 7) { orbit(dx, dy); vel = [lerp(vel[0], dx, .5), lerp(vel[1], dy, .5)]; used(); unscope(); } p.x = e.clientX; p.y = e.clientY; }
  else { p.x = e.clientX; p.y = e.clientY; if (P.size === 2 && pinch) { const q = pinchState(); if (q.d > 10 && pinch.d > 10) zoom(q.d / pinch.d); let t = q.an - pinch.an; t -= Math.round(t / (2 * Math.PI)) * 2 * Math.PI; S.roll += t; orbit(q.x - pinch.x, q.y - pinch.y); pinch = q; used(); } }
});
function up(e) {
  if (!P.delete(e.pointerId)) return; if (P.size === 1) { pinch = null; moved = 99; vel = [0, 0]; return; } if (P.size) return;
  if (e.type === 'pointerup' && moved <= 7 && performance.now() - downAt < 500) { vel = [0, 0]; tap(e.clientX, e.clientY); } else if (moved > 90 && pinch) vel = [0, 0]; pinch = null;
}
canvas.addEventListener('pointerup', up); canvas.addEventListener('pointercancel', up);
canvas.addEventListener('wheel', e => { e.preventDefault(); if (!S.fall) tween = null; zoom(Math.exp(-clamp(e.deltaY, -120, 120) * .0016)); used(); }, { passive: false });
canvas.addEventListener('keydown', e => {
  const k = { ArrowLeft: [22, 0], ArrowRight: [-22, 0], ArrowUp: [0, 22], ArrowDown: [0, -22] }[e.key]; if (k) { tween = S.fall ? tween : null; orbit(...k); } else if (e.key === '+' || e.key === '=') zoom(1.08); else if (e.key === '-') zoom(1 / 1.08); else if (e.key === 'Enter') tap(cssW / 2, cssH * .3); else return; e.preventDefault(); used();
});
function used() { if (!touched) { touched = true; $('hint').classList.add('off'); } }

/* ----- 点一下：追这束光，落在盘上就放一个光斑 ----- */
function tap(px, py) {
  if (S.fall || !V) return; used(); const v = view(), q = pixelRay(v, px / cssW, 1 - py / cssH), rin = Kerr.isco(S.a);
  const on = h => S.disk && h.r > rin && h.r < 16, t = Geo.trace(q, { step: .04, path: true, stop: on }); let msg;
  const hit = t.state === 'disk' && t.hits[t.hits.length - 1];
  if (hit) {
    S.spots[S.next] = { r: hit.r, phi: hit.phi + v.phi, t0: v.time - hit.t, on: 26 }; S.next = (S.next + 1) % 4; $('tClear').hidden = false;
    msg = `光斑放好了，离中心 ${hit.r.toFixed(1)} 倍引力半径。别处陆续冒出来的绿点，是同一个光斑绕远路来的像。`;
    if (!S.rate) setRate(5);
  } else if (t.state === 'sky') { const b = bend(v, t, px, py) / DEG; msg = b > 330 ? `这束星光绕着黑洞转了 ${(b / 360).toFixed(1)} 圈，才飞到你眼里。` : `这束星光在黑洞旁边拐了 ${b < 10 ? b.toFixed(1) : Math.round(b)}°，才飞到你眼里。`; }
  else msg = '顺着这个方向往回追，光线一头扎进黑洞。没有任何光能从那里飞来，所以是黑的。';
  drawRay(t); $('rayText').textContent = msg; closePanels(); $('ray').hidden = false;
}
const turnXY = (n, X) => { const c = Math.cos(X), s = Math.sin(X); return [n[0] * c - n[1] * s, n[0] * s + n[1] * c, n[2]]; }, dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
function bend(v, t, px, py) {                                                          // 实际转过的总角度，减去直线该转的角度
  const N = t.path.map(p => turnXY(p[1], p[2])), d = pixelRay(v, px / cssW, 1 - py / cssH); let sum = 0; for (let i = 1; i < N.length; i++) sum += Math.acos(clamp(dot(N[i - 1], N[i]), -1, 1));
  return Math.max(0, sum - Math.acos(clamp(-d.v / Math.hypot(d.v, Math.hypot(...d.w) * d.u), -1, 1)));
}
function drawRay(t) {                                                                  // 小图：在光线自己的平面里画路径
  const c = $('rayMap'), g = c.getContext('2d'); if (!g) return; const w = c.width, h = c.height, pts = t.path.map(([u, n, X]) => turnXY(n, X).map(x => x / Math.max(u, .012))), e1 = turnXY(t.path[0][1], 0);
  const k = t.path.reduce((b, p, i) => p[0] > t.path[b][0] ? i : b, 0), m = turnXY(t.path[k][1], t.path[k][2]); let e2 = m.map((x, i) => x - dot(m, e1) * e1[i]), l = Math.hypot(...e2); if (l < 1e-3) { e2 = [-e1[1], e1[0], 0]; l = Math.hypot(...e2) || 1; } e2 = e2.map(x => x / l);
  const R0 = 1 / t.path[0][0], z = h * .36 / 9, X = x => w * .40 + x * z, Y = y => h * .56 - y * z, far = (w * .60 - 18) / z, sq = x => x > far ? far : x;
  g.clearRect(0, 0, w, h); g.lineWidth = 2; const tr = pts.map(p => [dot(p, e1), dot(p, e2)]);
  if (S.disk) { const d = [e1[2], e2[2]], nz = Math.hypot(...d), rin = Kerr.isco(S.a); if (nz > 1e-3) { const a = [-d[1] / nz, d[0] / nz], th = 7 * (1 - nz) + 2; g.strokeStyle = '#d07a2c'; g.lineWidth = th; g.beginPath(); for (const s of [-1, 1]) { g.moveTo(X(a[0] * s * rin), Y(a[1] * s * rin)); g.lineTo(X(a[0] * s * 12), Y(a[1] * s * 12)); } g.stroke(); } }
  g.fillStyle = '#000'; g.strokeStyle = '#8b7866'; g.lineWidth = 2; g.beginPath(); g.arc(X(0), Y(0), Kerr.horizon(S.a) * z, 0, 7); g.fill(); g.stroke();
  g.strokeStyle = '#5ff0bd'; g.lineWidth = 3.5; g.lineJoin = 'round'; g.beginPath(); let on = false; tr.forEach(([x, y]) => { if (x > far + 1) { on = false; return; } on ? g.lineTo(X(x), Y(y)) : g.moveTo(X(x), Y(y)); on = true; }); g.stroke();
  let i = tr.findIndex(p => p[0] <= far + 1); if (i < 0) i = 0; const ex = X(sq(tr[i][0])), ey = clamp(Y(tr[i][1]), 12, h - 12); g.fillStyle = '#f6eee4'; g.beginPath(); g.arc(ex, ey, 8, 0, 7); g.fill(); g.fillStyle = '#050403'; g.beginPath(); g.arc(ex - 2, ey, 3.5, 0, 7); g.fill();
  if (t.state === 'disk') { const p = tr[tr.length - 1]; g.fillStyle = '#5ff0bd'; g.beginPath(); g.arc(X(p[0]), Y(p[1]), 7, 0, 7); g.fill(); }
}

/* ----- 标注：在 CPU 上扫一遍画面，找到每个现象真正所在的位置 ----- */
function scan(v) {
  const nx = 22, ny = Math.round(22 * clamp(cssH / cssW, .5, 2.2)), rin = Kerr.isco(S.a), B = {}; const add = (k, x, y, w = 1) => { const b = B[k] ??= { x: 0, y: 0, w: 0, best: -1 }; b.x += x * w; b.y += y * w; b.w += w; if (w > b.best) { b.best = w; b.bx = x; b.by = y; } };
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
    const x = (i + .5) / nx, y = (j + .5) / ny, q = pixelRay(v, x, y), t = Geo.trace(q, { step: .15, max: 90 }), vis = h => S.disk && h && h.r > rin && h.r < 13, h = t.hits.findIndex(vis);
    if (h < 0) { if (t.state === 'hole') add('hole', x, y); else if (!S.disk && t.state === 'sky') { const f = v.f, back = -dot(t.esc, [f.s, 0, f.m]); if (back > .97 && Math.abs(x - .5) < .4) add('ring', x, y, (back - .97) ** 2); } continue; }
    const H = t.hits[h], g = Kerr.gEL(H.r, S.a, q.E0, q.L0); if (h === 0) { const back = -Math.cos(H.phi); if (back > .85 && H.r > 4 && H.r < 8.5) add('far', x, y, Math.exp(6 * y)); if (H.r < 10 && H.r > rin * 1.7) add(g > 1 ? 'hot' : 'cold', x, y, Math.abs(g - 1) ** 2 * (Math.abs(x - .5) < .4 ? 1 : .05)); } else if (h === 1) add('under', x, y);
  }
  return B;
}
function drawTags() {
  const box = $('tags'); box.textContent = ''; if (!S.tags || S.fall || !V || S.scope > .5) return; const B = scan(view()), L = [];
  const put = (k, text, best) => { const b = B[k]; if (b && b.w > (k === 'hole' || k === 'under' ? 3 : 1e-3)) L.push({ text, x: (best ? b.bx : b.x / b.w) * cssW, y: (1 - (best ? b.by : b.y / b.w)) * cssH }); };
  put('hole', '黑影：没有光能从这里来'); put('far', '盘的背面，被弯到了上方', 1); put('under', '盘的底面，从下方绕过来', 1); if (S.freq) { put('hot', '朝你冲来：更亮更白', 1); put('cold', '离你远去：更暗更红', 1); } put('ring', '背后的星光被拉成圆环', 1);
  const cx = B.hole ? B.hole.x / B.hole.w * cssW : cssW / 2, cy = B.hole ? (1 - B.hole.y / B.hole.w) * cssH : cssH / 2, bottom = cssH - (cssW >= 900 ? 110 : 96), Hs = 30, svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg'); box.append(svg);
  for (const t of L) {                                                                 // 标签沿着离开洞心的方向往外放，再上下错开
    const el = t.el = document.createElement('span'); el.textContent = t.text; box.append(el); t.w = el.offsetWidth || t.text.length * 14.2 + 20; let dx = t.x - cx, dy = t.y - cy; const l = Math.hypot(dx, dy) || 1, far = t.text.startsWith('黑影') ? 0 : clamp(cssH * .11, 60, 100);
    if (far && Math.abs(dy / l) < .45) dy = l * .45 * (dy < 0 ? -1 : 1); t.ty = t.y + dy / l * far - Hs / 2; t.tx = clamp(t.x + dx / l * far - t.w / 2, 12, cssW - t.w - 12); }
  L.sort((a, b) => a.ty - b.ty); let y0 = 84; for (const t of L) { t.ty = Math.max(t.ty, y0); y0 = t.ty + Hs + 6; } y0 = bottom; for (const t of [...L].reverse()) { t.ty = Math.min(t.ty, y0 - Hs); y0 = t.ty - 6; }
  for (const t of L) { t.el.style.left = t.tx + 'px'; t.el.style.top = t.ty + 'px'; if (t.text.startsWith('黑影')) continue; const lx = clamp(t.x, t.tx + 12, t.tx + t.w - 12), ly = t.y > t.ty + Hs / 2 ? t.ty + Hs - 4 : t.ty;
    const p = document.createElementNS('http://www.w3.org/2000/svg', 'path'); p.setAttribute('d', `M${lx.toFixed(1)} ${ly.toFixed(1)}L${t.x.toFixed(1)} ${t.y.toFixed(1)}m-3.5 0a3.5 3.5 0 1 0 7 0a3.5 3.5 0 1 0-7 0`); p.setAttribute('fill', 'none'); const q = p.cloneNode(); p.setAttribute('stroke', '#0e0b09'); p.setAttribute('stroke-opacity', '.6'); p.setAttribute('stroke-width', '4.5'); q.setAttribute('stroke', '#fff'); q.setAttribute('stroke-width', '1.5'); svg.append(p, q); }
}

/* ----- 坠落 ----- */
function startFall() {
  closePanels(); $('ray').hidden = true; used(); if (S.fall) return; S.home = { r: S.r, th: S.th, roll: S.roll, half: S.half }; S.fall = {}; S.scopeOn = false; dirtyTags = true; $('sheet').hidden = true;
  $('dock').hidden = true; $('hud').hidden = false; $('back').classList.remove('done'); $('back').textContent = '回到外面'; say('先飞到 14 倍引力半径处……'); $('hudDist').textContent = $('hudTime').textContent = '—';
  const go = () => { const s = Fall.start(S.a, S.r, S.th); S.fall = { s, phi0: S.phi + Kerr.gphi(S.r, S.a), T0: S.clock + S.r + 2 * Math.log(S.r), said: 0, end: 0 }; };
  fly({ r: clamp(S.r, 9, 14), th: clamp(S.th, 25 * DEG, 155 * DEG), half: .62, yaw: 0, pitch: 0, shift: .1 }, 1.8, go);
}
const say = t => { if ($('say').textContent !== t) $('say').textContent = t; };
const km = r => { const x = r * MKM; return x >= 1e8 ? (x / 1e8).toFixed(2) + ' 亿公里' : Math.round(x / 1e4).toLocaleString('zh-CN') + ' 万公里'; }, mmss = t => { const s = Math.max(0, t * MSEC); return s < 60 ? s.toFixed(0) + ' 秒' : `${Math.floor(s / 60)} 分 ${String(Math.floor(s % 60)).padStart(2, '0')} 秒`; };
function stepFall(dt) {
  const F = S.fall; if (!F || !F.s) return; const s = F.s, rp = Kerr.horizon(S.a), rm = 2 - rp, stop = Math.max(rm + .12 * (rp - rm), .34);
  if (!F.end) { Fall.step(s, dt * clamp(.30 * s.r, .10, 4.5) * clamp(.35 + s.tau / 6, 0, 1)); if (s.r <= rp && !F.cross) F.cross = s.tau; if (s.r <= stop) { F.end = 1; $('back').textContent = '重新回到外面'; $('back').classList.add('done'); } }
  if (!tween) S.half = lerp(S.half, s.r < rp * 1.3 ? 1.05 : .8, 1 - Math.exp(-dt * .5));
  const ph = Kerr.photon(S.a, -1), isco = Kerr.isco(S.a), lines = [[99, '松手了。你感觉不到重量，这就是自由落体。拖动画面可以转头。'], [11.5, '你在慢慢加速。按银河系中心那个黑洞的大小算，全程只要二十分钟左右。'], [7.5, '星空开始往前方聚拢：速度越快，光越像迎面打来的雨。'], [Math.max(isco * 1.25, ph * 1.25), '盘在你身边铺开，迎面来的光越来越蓝。'], [ph, '这一带，连光都能绕着黑洞打转。'], [rp * 1.22, '前面就是视界。那里没有墙，也没有任何记号。'], [rp, '过去了。从现在起，你发出的光再也到不了外面。'], [rp - .45 * (rp - stop), '外面的星光还照得到你，可是每条路都通向更里面。拖动画面，回头看看。']];
  let t = lines[0][1]; for (const [r, x] of lines) if (s.r <= r) t = x; if (F.end) t = '画面停在这里。再往里，没人知道这些方程还对不对。拖动画面，可以回头看外面的宇宙。'; say(t);
  $('hudDistName').textContent = s.r > rp ? '离视界' : '越过视界已有'; $('hudDist').textContent = s.r > rp ? km(s.r - rp) : mmss(s.tau - F.cross); $('hudTime').textContent = mmss(s.tau);
}
$('back').addEventListener('click', () => { const h = S.home || VIEWS.side; tween = null; S.fade = calm ? 1 : 0; S.fall = null; Object.assign(S, { r: h.r * 1.25, th: h.th, roll: h.roll, half: h.half, yaw: 0, pitch: 0, shift: BASE }); S.clock += 60; fly({ r: h.r, fade: 1 }, 1.4); $('hud').hidden = true; $('dock').hidden = false; dirtyTags = true; });

/* ----- 面板 ----- */
const panels = { bView: 'panelView', bTune: 'panelTune' };
function closePanels() { for (const b in panels) { $(panels[b]).hidden = true; $(b).setAttribute('aria-expanded', 'false'); } $('ray').hidden = true; }
for (const b in panels) $(b).addEventListener('click', () => { const open = $(panels[b]).hidden; closePanels(); used(); if (open) { $(panels[b]).hidden = false; $(b).setAttribute('aria-expanded', 'true'); } });
$('rayClose').addEventListener('click', () => { $('ray').hidden = true; });
$('bTags').addEventListener('click', () => { S.tags = !S.tags; closePanels(); used(); $('bTags').setAttribute('aria-pressed', S.tags); dirtyTags = true; if (!S.tags) $('tags').textContent = ''; });
$('bFall').addEventListener('click', startFall);
const sheet = open => { closePanels(); used(); $('sheet').hidden = !open; const side = cssW >= 900; $('dock').hidden = open && !side; S.side = 200 / cssW * 2; dirtyTags = true; if (open) { $('sheet').scrollTop = 0; $('sheetClose').focus({ preventScroll: true }); } else $('bInfo').focus({ preventScroll: true }); };
$('bInfo').addEventListener('click', () => sheet($('sheet').hidden)); $('sheetClose').addEventListener('click', () => sheet(false));
addEventListener('keydown', e => { if (e.key === 'Escape') { if (!$('sheet').hidden) sheet(false); else closePanels(); } });
function markViews(id) { for (const b of $('views').children) b.setAttribute('aria-pressed', b.dataset.v === id); $('viewNote').textContent = VIEWS[id]?.note || '也可以直接在画面上拖动和缩放。'; }
$('views').innerHTML = Object.entries(VIEWS).map(([k, v]) => `<button class="chip" data-v="${k}" aria-pressed="${k === 'side'}">${v.name}</button>`).join('');
$('views').addEventListener('click', e => { const k = e.target.dataset?.v; if (!k) return; const v = VIEWS[k]; S.scopeOn = !!v.scope; markViews(k); vel = [0, 0]; let r = v.roll; while (r - S.roll > Math.PI) r -= 2 * Math.PI; while (r - S.roll < -Math.PI) r += 2 * Math.PI; fly({ r: Math.max(v.r, minR()), th: v.th, roll: r, half: v.half }, 1.6); dirtyTags = true; });
const slide = (id, set, get) => { const el = $(id); el.addEventListener('input', () => { set(el.value / 100); show(); dirtyTags = true; }); return () => { el.value = Math.round(get() * 100); }; };
const sync = [slide('spin', x => { S.a = x >= 1 ? .998 : +(1 - (1 - x) ** 1.35).toFixed(3); S.r = Math.max(S.r, minR()); }, () => 1 - (1 - Math.min(S.a, .998)) ** (1 / 1.35)), slide('temp', x => { S.temp = 2600 * (14000 / 2600) ** x; }, () => Math.log(S.temp / 2600) / Math.log(14000 / 2600)), slide('rate', x => { S.rate = x < .04 ? 0 : 30 * x * x; }, () => Math.sqrt(S.rate / 30))];
const setRate = v => { S.rate = v; sync[2](); show(); };
function show() {
  const rp = Kerr.horizon(S.a); $('spinOut').textContent = S.a < .001 ? '不转' : `极限的 ${(S.a * 100).toFixed(S.a > .99 ? 1 : 0)}%`; $('tempOut').textContent = `${Math.round(S.temp / 100) * 100} 度`; $('rateOut').textContent = S.rate ? `${(S.rate / 6).toFixed(1)} 倍` : '暂停';
}
const flag = (id, key) => $(id).addEventListener('click', () => { S[key] = !S[key]; $(id).setAttribute('aria-pressed', S[key]); dirtyTags = true; });
$('tClear').addEventListener('click', () => { S.spots = []; S.next = 0; $('tClear').hidden = true; });
flag('tDisk', 'disk'); flag('tShift', 'freq'); flag('tGrid', 'grid');

/* ----- 现场核对：前三项由显卡用画面里同一段追光程序算，后两项由处理器算 ----- */
function selfCheck() {
  const g = R.gl, out = [], n = 1024, B = R.gbuf(n, 1), row = (a, r, th, half, ox) => {     // 横着打一排光线，读回每条的去向
    const v = makeView({ a, r, th, half, ox, oy: 0 }, 1); Object.assign(v, { temp: 4500, gain: 1, shift: 1, seen: 1, hole: [.5, .5] }); v.fy = 1e-7; R.setSpin(a); R.trace(v, B, n, 1, 0, 1, .2, 1); g.bindFramebuffer(g.FRAMEBUFFER, B.f); g.readBuffer(g.COLOR_ATTACHMENT0); const d = new Uint32Array(n * 4); g.readPixels(0, 0, n, 1, g.RGBA_INTEGER, g.UNSIGNED_INT, d); return { v, d }; };
  const impact = (v, x) => { const q = pixelRay(v, x, .5); return q.L0 / q.E0; };
  const edge = (a, sgn, guess) => {                                                      // 先粗后细，找到黑影边缘的碰撞参数
    const si = Math.abs(guess) * Math.sqrt(1 - 2 / 40) / 40; let c = -sgn * si / Math.sqrt(1 - si * si), w = Math.abs(c) * .2, b = 0;
    for (let k = 0; k < 3; k++) { const { v, d } = row(a, 40, Math.PI / 2, w, c); let i = 1; for (; i < n; i++) if (((d[i * 4 + 1] >>> 30) & 1) !== ((d[i * 4 - 3] >>> 30) & 1)) break; if (i === n) return NaN; const x = i / n; b = impact(v, x); c = v.fx * (2 * x - 1) + v.ox; w /= 40; } return b; };
  const add = (name, th, got, unit = '', tol = 1e-3) => out.push({ name, th, got, unit, tol });
  add('黑影半径（不自转）', 3 * Math.sqrt(3), Math.abs(edge(0, 1, 5.196)), ' GM/c²');
  const a = .9, xi = r => (r * r * (3 - r) - a * a * (r + 1)) / (a * (r - 1)), p = xi(Kerr.photon(a)), m = xi(Kerr.photon(a, -1)); add('自转 90%，顺着转的一侧影子边缘', Math.abs(p), Math.abs(edge(a, 1, p)), ' GM/c²'); add('自转 90%，逆着转的一侧影子边缘', Math.abs(m), Math.abs(edge(a, -1, m)), ' GM/c²');
  {                                                                                      // 远处一束光：从镜头到无穷远实际转过的角度，减去直线该转的角度
    const { v, d } = row(0, 4000, Math.PI / 2, 1e-6, .025), i = 512 * 4, un = q => (q & 4194303) / 4194303 * 2 - 1; let x = un(d[i]), y = un(d[i + 1]);
    if (Math.abs(x) + Math.abs(y) > 1) { const t = x; x = (1 - Math.abs(y)) * (x < 0 ? -1 : 1); y = (1 - Math.abs(t)) * (y < 0 ? -1 : 1); }
    const q = pixelRay(v, 512.5 / n, .5), b = Math.abs(q.L0 / q.E0), beta = Math.asin(b / 4000); let psi = Math.atan2(y, x); if (psi < 0) psi += 2 * Math.PI;
    add('远处星光的偏折角', (2 / b * (1 + Math.cos(beta)) + 15 * Math.PI / 4 / b ** 2 + 128 / 3 / b ** 3) / DEG, (psi - Math.PI + beta) / DEG, '°');
  }
  { const iscoNum = q => { let lo = Kerr.photon(q) * 1.02, hi = 9; const E = r => (1 - 2 / r + q / r ** 1.5) / Math.sqrt(1 - 3 / r + 2 * q / r ** 1.5), Lz = r => Math.sqrt(r) * (1 - 2 * q / r ** 1.5 + q * q / (r * r)) / Math.sqrt(1 - 3 / r + 2 * q / r ** 1.5);
      const drop = r => { const e = E(r), l = Lz(r), s = { a: q, E: e, L: l, C: (l - q * e) ** 2 }, h = .04; let y = [r * (1 - 1e-5), 0, Math.PI / 2, 0, 0, 0, 0]; for (let i = 0; i < 6000; i++) { const f = z => Fall.rhs(s, z).slice(0, 2), A = (y, k, h) => [y[0] + k[0] * h, y[1] + k[1] * h, y[2], 0, 0, 0, 0], k1 = f(y), k2 = f(A(y, k1, h / 2)), k3 = f(A(y, k2, h / 2)), k4 = f(A(y, k3, h)); y = [y[0] + h / 6 * (k1[0] + 2 * k2[0] + 2 * k3[0] + k4[0]), y[1] + h / 6 * (k1[1] + 2 * k2[1] + 2 * k3[1] + k4[1]), Math.PI / 2, 0, 0, 0, 0]; if (y[0] < r * .97) return true; } return false; };
      for (let i = 0; i < 16; i++) { const m = (lo + hi) / 2; drop(m) ? lo = m : hi = m; } return (lo + hi) / 2; }; add('最内稳定圆轨道（不自转）', 6, iscoNum(0), ' GM/c²', 5e-3); }
  { const s = Fall.start(0, 14, 1.2); let last = s.tau, r0 = 14, prev = s.r; for (let i = 0; i < 20000 && s.r > 2; i++) { prev = s.r; last = s.tau; Fall.step(s, .01); } const got = last + (s.tau - last) * (prev - 2) / (prev - s.r), et = Math.acos(2 * 2 / r0 - 1), th = Math.sqrt(r0 ** 3 / 8) * (et + Math.sin(et)); add('从 14 倍引力半径落到视界，自己表上的时间', th, got, ' GM/c³'); }
  R.free(B); R.spin = -1; R.key = R.hiKey = ''; return out;
}
$('check').addEventListener('click', () => {
  const box = $('checkOut'); box.textContent = '正在算……'; requestAnimationFrame(() => setTimeout(() => {
    let res; try { res = selfCheck(); } catch (e) { box.textContent = '这台设备没能算完：' + e.message; return; } box.textContent = ''; let bad = 0;
    for (const r of res) { const err = Math.abs(r.got / r.th - 1), d = document.createElement('div'); d.className = 'res'; const ok = err < r.tol; if (!ok) bad++; const f = x => Number.isFinite(x) ? x.toFixed(4) : '没算出来'; const b = document.createElement('b'), s = document.createElement('span'), m = document.createElement('em'); b.textContent = r.name; s.textContent = `答案 ${f(r.th)}，算得 ${f(r.got)}${r.unit}`; m.textContent = Number.isFinite(err) ? `相差 ${err < 1e-6 ? '不到百万分之一' : (err * 1e6).toFixed(0).length > 4 ? (err * 100).toFixed(2) + '%' : '百万分之 ' + Math.max(1, Math.round(err * 1e6))}` : '失败'; if (!ok) m.className = 'bad'; d.append(b, s, m); box.append(d); }
    const p = document.createElement('p'); p.textContent = bad ? `有 ${bad} 项偏差偏大，这台设备的显卡精度可能不够，画面仍可看，但数字别太当真。` : '全部对得上。长度单位 GM/c² 是引力半径，时间单位 GM/c³ 是光走过这段距离的时间。'; box.append(p);
  }, 30)); });

/* ----- 主循环 ----- */
let lastT = 0, acc = 0;
function tick(now) {
  if (dead) return; requestAnimationFrame(tick); const gap = now - lastT; if (gap < 9.5) return; lastT = now; const dt = Math.min(gap / 1000, .05); quality(gap, now);
  stepTween(dt); if (!P.size && (Math.abs(vel[0]) + Math.abs(vel[1]) > .05)) { orbit(vel[0], vel[1]); const k = Math.exp(-dt * 3.2); vel = [vel[0] * k, vel[1] * k]; }
  if (!P.size && !S.fall) S.phi += S.drift * dt; S.clock += S.rate * dt; stepFall(dt);
  const go = (k, to, sp) => { S[k] = calm || Math.abs(S[k] - to) < .004 ? to : lerp(S[k], to, 1 - Math.exp(-dt * sp)); }; go('seen', S.disk ? 1 : 0, 5); go('shiftOn', S.freq ? 1 : 0, 5); go('gridOn', S.grid ? 1 : 0, 6); go('scope', S.scopeOn ? 1 : 0, 2.2); if (!S.fall) go('shift', !$('sheet').hidden && cssW < 900 ? .26 : !$('panelTune').hidden || !$('panelView').hidden ? .12 : !$('ray').hidden ? .07 : BASE, 7);
  V = view(); if (!R.gl.isContextLost()) R.frame(V, LEVELS[Q.lv][1]);
  const k = V.key; if (k !== viewKey) { viewKey = k; stillFor = 0; dirtyTags = true; if (S.tags) $('tags').style.opacity = 0; } else stillFor += dt;
  if (dirtyTags && stillFor > .12) { dirtyTags = false; drawTags(); $('tags').style.opacity = 1; }
  $('where').textContent = S.fall ? '自由落体中' : `离中心 ${S.r < 10 ? S.r.toFixed(1) : Math.round(S.r)} 倍引力半径`;
}
function fatal(t, x) { $('fatalTitle').textContent = t; $('fatalText').textContent = x; $('fatal').hidden = false; }
function boot() {
  let g = null; try { g = canvas.getContext('webgl2', { alpha: false, antialias: false, depth: false, stencil: false, powerPreference: 'high-performance', preserveDrawingBuffer: false }); } catch {}
  if (!g) { $('where').textContent = ''; $('hint').hidden = true; $('dock').hidden = true; fatal('这里打不开 3D 画面', '光线要靠显卡来算，需要浏览器支持 WebGL 2。换成新版 Chrome 打开，或在设置里打开「硬件加速」再试。'); return false; }
  R = new Renderer(g); W = H = 0; layout(); return true;
}
canvas.addEventListener('webglcontextlost', e => { e.preventDefault(); dead = true; fatal('显卡暂时断开了', '通常过几秒会自己恢复。如果一直这样，刷新一下页面。'); });
canvas.addEventListener('webglcontextrestored', () => { try { if (boot()) { $('fatal').hidden = true; dead = false; lastT = performance.now(); requestAnimationFrame(tick); } } catch (e) { fatal('没能恢复画面', '刷新一下页面就好。'); } });
document.addEventListener('visibilitychange', () => { Q.gaps.length = 0; lastT = performance.now(); });
addEventListener('resize', layout);
function start(saved) {
  if (saved && typeof saved === 'object') for (const k of ['a', 'r', 'th', 'phi', 'roll', 'half', 'temp', 'rate', 'disk', 'freq', 'grid', 'tags']) if (typeof saved[k] === typeof S[k]) S[k] = saved[k];
  for (const [id, k] of [['tDisk', 'disk'], ['tShift', 'freq'], ['tGrid', 'grid'], ['bTags', 'tags']]) $(id).setAttribute('aria-pressed', S[k]); sync.forEach(f => f()); show(); markViews('side');
  if (matchMedia('(pointer: fine)').matches) $('hint').textContent = '拖动环绕，滚轮缩放，点一下盘面';
  requestAnimationFrame(() => setTimeout(() => { try { if (boot()) { lastT = performance.now(); requestAnimationFrame(tick); setTimeout(used, 9000); } } catch (e) { fatal('画面没能启动', '这台设备的显卡没能运行追光程序。换一台设备或更新浏览器再试。'); console.error(e); } }, 20));
}
const hot = window.claude?.hot; hot?.snapshot?.(() => { const o = {}; for (const k of ['a', 'r', 'th', 'phi', 'roll', 'half', 'temp', 'rate', 'disk', 'freq', 'grid', 'tags']) o[k] = S.fall && S.home?.[k] !== undefined ? S.home[k] : S[k]; return o; });
if (hot?.ready) hot.ready(start); else start(hot?.data);
