(() => {
/* 四个开场页共用：滚动进度、主循环、返回主页 */
const root = document.documentElement, $ = (q, e = document) => e.querySelector(q);
const clamp = (x, a = 0, b = 1) => x < a ? a : x > b ? b : x, ramp = (x, a, b) => clamp((x - a) / (b - a)), soft = x => x * x * (3 - 2 * x), mix = (a, b, t) => a + (b - a) * t, follow = (dt, k) => 1 - Math.exp(-dt * k);
const on = (e, v) => { if (e.classList.contains('on') !== !!v) e.classList.toggle('on'); };
/* 从主页的卡片点进来的：画面已经在位，文字淡入就行；返回时退回去，卡片会缩回原处 */
const FROM = (() => { try { const u = new URL(document.referrer); return u.origin === location.origin && u.pathname === '/'; } catch { return false; } })();
$('.back').addEventListener('click', e => { if (FROM && history.length > 1) { e.preventDefault(); history.back(); } });
for (const t of ['pageswap', 'pagereveal']) addEventListener(t, e => { for (const k of ['ready', 'finished', 'updateCallbackDone']) e.viewTransition?.[k].catch(() => {}); }); // 另一头不支持过渡时，安静地直接换页
if (!root.classList.contains('js')) return;
$('.top').addEventListener('click', e => { e.preventDefault(); scrollTo({ top: 0, behavior: 'smooth' }); });
const pin = $('.pin'), act = $('.act'), bar = $('.bar'), skip = $('.skip'), hint = $('.hint'), fine = matchMedia('(pointer:fine)').matches;
let L = 1, W = 1, H = 1, y = scrollY, s = 0, still = 0, last = performance.now(), size = () => {}, draw = () => {};
function measure() { L = pin.offsetHeight; W = root.clientWidth; H = innerHeight; size(); }
function tick(now) {
  requestAnimationFrame(tick); const gap = now - last; last = now; const dt = clamp(gap / 1000, 0, .05), d = scrollY - y; if (Math.abs(d) < .4) { y = scrollY; still += dt; } else { y += d * follow(dt, fine ? 13 : 26); still = 0; }
  s = y / L; bar.classList.toggle('off', scrollY > act.offsetHeight - L + 12); draw(dt, gap, now); // s：已经往下滑了几屏
}
const start = () => { measure(); addEventListener('resize', measure); addEventListener('load', measure); y = scrollY; s = y / L; requestAnimationFrame(tick); };

/* ---------- 黑洞：实时追光，滚动先靠近、再自由落体 ---------- */
const hc = $('canvas', pin), hi = $('.hi'), low = $('.low'), read = $('.read'), dist = $('b', read), DEG = Math.PI / 180;
const LEVELS = [[.22e6, 26e3], [.36e6, 45e3], [.6e6, 80e3], [.95e6, 140e3], [1.5e6, 240e3], [2.4e6, 420e3]]; // 像素数、每帧光线数
const Q = { lv: Math.min(innerWidth, innerHeight) < 600 && !(navigator.hardwareConcurrency >= 8 && navigator.deviceMemory >= 8) ? 2 : 3, gaps: [], good: 0 }, SPIN = .9, NEAR = 14, END = 1.5, EDGE = 1 + Math.sqrt(1 - SPIN * SPIN), KM = 6.35e6; // 银河系中心黑洞的引力半径，公里
let R = null, live = false, booting = false, path = null, clock = 300, turn = .6, spin = 0, hw = 0, hh = 0, odd = false;
async function boot() {
  if (booting) return; booting = true;
  try {
    await new Promise((ok, no) => { const e = document.createElement('script'); e.src = $('link[data-hole]').href; e.onload = ok; e.onerror = no; document.head.append(e); });
    const { Fall, Renderer } = Hole, gl = hc.getContext('webgl2', { alpha: false, antialias: false, depth: false, stencil: false, powerPreference: 'high-performance' }); if (!gl) return;
    path = []; for (let p = Fall.start(SPIN, NEAR, 80 * DEG); ; Fall.step(p, .02 * p.r)) { path.push({ ...p }); if (p.r < END) break; }
    R = await new Renderer(gl).ready(); live = true;
  } catch (e) { console.warn('黑洞改用静态图：', e); }
}
hc.addEventListener('webglcontextlost', e => { e.preventDefault(); live = false; R = null; pin.classList.remove('lit'); });
hc.addEventListener('webglcontextrestored', () => { booting = false; hw = 0; boot(); });
function fallAt(r) { let a = 0, b = path.length - 1; while (b - a > 1) { const m = a + b >> 1; path[m].r > r ? a = m : b = m; } const p = path[a], q = path[b], t = ramp(r, p.r, q.r), o = {}; for (const k in p) o[k] = mix(p[k], q[k], p.r === q.r ? 0 : t); return o; }
const radius = () => { const q = ramp(s, .5, 1.34); return q > 0 ? NEAR * (END / NEAR) ** q : 30 * (NEAR / 30) ** soft(ramp(s, 0, .5)); };
function view() {
  const { Kerr, Fall, makeView } = Hole, aspect = hc.clientWidth / hc.clientHeight, wide = aspect > 1, k = soft(ramp(s, 0, .5)), q = ramp(s, .5, 1.34), C = { a: SPIN, th: 80 * DEG, roll: -.42, r: radius() };
  let phi = turn, time = clock;
  if (q <= 0) { C.half = mix(wide ? .52 : .36, .62, k); phi += Kerr.gphi(C.r, SPIN); time += C.r + 2 * Math.log(C.r); }
  else { const p = fallAt(C.r); C.r = p.r; C.th = p.th; C.k = Fall.frame(p)[1]; C.half = mix(.62, 1.05, soft(q)); phi += Kerr.gphi(NEAR, SPIN) + p.phi; time += NEAR + 2 * Math.log(NEAR) + p.T; }
  const c = 1 - soft(ramp(s, .15, 1)), fx = wide ? C.half * aspect : C.half, fy = wide ? C.half : C.half / aspect; C.ox = (wide ? -.36 * fx * c : 0) + (wide ? .3 : .11) * C.half * (1 - c); C.oy = (wide ? .02 : .19) * fy * c + .035 * fy * (1 - c); // 自旋会把影子拖偏一点，掉到底时挪正
  return Object.assign(makeView(C, aspect), { phi, time, spots: new Array(16).fill(0), temp: 4500, gain: 5.6, shift: 1, seen: 1, stars: .6, grid: 0, bloom: .12, expo: 1 - .42 * Math.sin(Math.PI * ramp(s, .4, 1.36)), scope: 0, fade: 1, sigma: 1 });
}
function fit() {
  const w = hc.clientWidth || 1, h = hc.clientHeight || 1, d = Math.min(devicePixelRatio || 1, 2.5), k = Math.min(1, Math.sqrt(LEVELS[Q.lv][0] / (w * h * d * d))), a = Math.max(32, Math.round(w * d * k)), b = Math.max(32, Math.round(h * d * k));
  if (a !== hw || b !== hh) { hw = hc.width = a; hh = hc.height = b; R.resize(a, b); }
}
function quality(gap) { // 看帧间隔升降档，和正式页面同一套
  if (gap > 400) { Q.gaps.length = 0; return; } Q.gaps.push(gap); if (Q.gaps.length < 24) return;
  const m = Q.gaps.sort((a, b) => a - b)[12]; Q.gaps.length = 0;
  if (m > 25 && Q.lv > 0) { Q.lv -= m > 50 && Q.lv > 1 ? 2 : 1; Q.top = Q.lv; Q.good = 0; } else if (m < 18.5 && Q.lv < (Q.top ?? 5) && ++Q.good > 1) { Q.good = 0; Q.lv++; }
}
let drag = null, told = 0; // 横着拖，绕着黑洞转
draw = (dt, gap) => {
  told += dt; const down = s > .34 && s < 1.13; on(hi, told > .25 && s < .3); on(hint, told > 1.6 && s < .05); on(low, s > 1.17); on(read, down && s > .56); on(skip, down);
  if (down) { read.style.setProperty('--k', mix(.62, 1.12, ramp(s, .56, 1.08)).toFixed(3)); const km = (radius() - EDGE) * KM, text = km >= 1e8 ? (km / 1e8).toFixed(2) + ' 亿公里' : Math.round(km / 1e4).toLocaleString('zh-CN') + ' 万公里'; if (dist.textContent !== text) dist.textContent = text; }
  boot(); if (!live) return;
  if (!drag && Math.abs(spin) > .002) { turn += spin * dt; spin *= Math.exp(-dt * 2.6); }
  clock += 6 * dt; odd = !odd; if (still > 8 && !drag && Math.abs(spin) < .002 && odd) return; // 停着看久了就隔帧画，省电
  if (still < 1 || Q.gaps.length) quality(gap); fit(); R.frame(view(), LEVELS[Q.lv][1]); pin.classList.add('lit');
};
pin.addEventListener('pointerdown', e => { if (e.button || e.target.closest('a')) return; drag = { x: e.clientX, t: e.timeStamp }; spin = 0; if (e.pointerType === 'mouse') pin.setPointerCapture(e.pointerId); });
pin.addEventListener('pointermove', e => { if (!drag) return; const d = (drag.x - e.clientX) / W * 2.6, t = Math.max(e.timeStamp - drag.t, 1); turn += d; spin = clamp(mix(spin, d / t * 1000, .5), -4, 4); drag = { x: e.clientX, t: e.timeStamp }; still = 0; });
for (const t of ['pointerup', 'pointercancel']) pin.addEventListener(t, () => { drag = null; });
start();
})();
