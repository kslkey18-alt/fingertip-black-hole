/* ---------- 物理：克尔（旋转）黑洞，单位 G = M = c = 1 ----------
   光子用 Mino 参数 λ 推进。令 u = 1/r，n = 球面上的单位方向：
     u'' = 2cu(E + cu²) − K u(1 − 3u + 2a²u²)          c = a(aE − L)
     n'' = a²(E² − m²) n_z ẑ − (J² + 2a²(E² − m²) n_z²) n     J² = Q + L²
   再积分两个量：只依赖 r 的方位角 χ，和到达时间 t（内行 Kerr–Schild 坐标，视界处处处正则）。
   着色器里的 march() 是同一套公式的单精度版本。 */
const Kerr = {
  horizon: a => 1 + Math.sqrt(1 - a * a),
  photon: (a, s = 1) => 2 * (1 + Math.cos(2 / 3 * Math.acos(-s * a))),            // 赤道面圆形光轨，s=1 顺行
  isco(a, s = 1) {                                                                  // Bardeen–Press–Teukolsky
    const c = Math.cbrt, z1 = 1 + c(1 - a * a) * (c(1 + a) + c(1 - a)), z2 = Math.sqrt(3 * a * a + z1 * z1);
    return 3 + z2 - s * Math.sqrt((3 - z1) * (3 + z1 + 2 * z2));
  },
  omega: (r, a) => 1 / (r * Math.sqrt(r) + a),
  /* 盘上圆轨道气体看到的频率是 1/g；E、L 是光子的能量和角动量（以观察者测到的频率为 1） */
  g(r, a, E, L) { const q = r * Math.sqrt(r); return Math.sqrt(r * r * r - 3 * r * r + 2 * a * q) / ((q + a) - L); /* E=1 时 */ },
  gEL(r, a, E, L) { const q = r * Math.sqrt(r); return Math.sqrt(r * r * r - 3 * r * r + 2 * a * q) / ((q + a) * E - L); },
  /* Page & Thorne (1974) 薄盘单位面积辐射通量，归一化常数略去 */
  flux(r, a) {
    const x0 = Math.sqrt(Kerr.isco(a)), x = Math.sqrt(r); if (x <= x0) return 0;
    const t = Math.acos(a) / 3, x1 = 2 * Math.cos(t - Math.PI / 3), x2 = 2 * Math.cos(t + Math.PI / 3), x3 = -2 * Math.cos(t);
    const f = (p, q, s) => 3 * (p - a) ** 2 / (p * (p - q) * (p - s)) * Math.log((x - p) / (x0 - p));
    const lead = a < 1e-9 ? 0 : 1.5 * a * Math.log(x / x0);
    const third = a < 1e-9 ? [x1, x3].map((p, i) => 3 * p * p / (p * p * (p - [x3, x1][i])) * Math.log((x - p) / (x0 - p))).reduce((s, v) => s + v, 0)
      : f(x1, x2, x3) + f(x2, x1, x3) + f(x3, x1, x2);
    return (x - x0 - lead - third) / (x ** 4 * (x ** 3 - 3 * x + 2 * a));
  },
  gphi(r, a) {                                                                      // φ_KS − φ_BL，∫ a/Δ dr
    if (a < 1e-6) return -a / r;
    const s = Math.sqrt(1 - a * a), p = 1 + s, m = 1 - s; return a / (2 * s) * Math.log(Math.abs((r - p) / (r - m)));
  },
};

/* 参考系取自由落体（Doran）标架：分量 k = (k0, k_r, k_θ, k_φ)，在视界上没有奇点 */
const Frame = {
  make(a, r, th) {
    const s = Math.sin(th), m = Math.cos(th), rho = Math.sqrt(r * r + a * a * m * m), h = Math.sqrt(r * r + a * a);
    return { a, r, th, s, m, rho, h, al: Math.sqrt(2 * r) / rho };
  },
  /* 光子或粒子：由标架分量得到守恒量，和 Mino 参数下的速度（沿时间向前） */
  constants(f, k) {
    const E = k[0] - f.al * k[1], l = f.h * k[3] - f.al * f.a * f.s * k[1], L = l * f.s;
    const dr = f.rho * (f.h * (k[1] - f.al * k[0]) + f.al * f.a * f.s * k[3]), dth = f.rho * k[2];
    return { E, L, l, dr, dth };
  },
  /* 悬停者：零角动量观察者（自旋为 0 时就是静止不动的人） */
  hover(f) {
    const { a, r, s, rho, h, al } = f, D = r * r - 2 * r + a * a, A = h ** 4 - a * a * D * s * s, ut = Math.sqrt(A / (rho * rho * D)), w = 2 * a * r / A;
    return [ut, al * ut * (1 - a * s * s * w), 0, h * s * w * ut];
  },
  /* 有质量粒子（质量 1）的标架分量，下落时 dr<0，过视界不出奇点 */
  particle(f, E, l, dr, dth) {
    const L = l * f.s, P = E * f.h * f.h - f.a * L, C = (dth * dth + (f.a * E * f.s - l) ** 2 + f.a * f.a * f.m * f.m) + f.r * f.r, q = Math.sqrt(2 * f.r);
    const D = f.r * f.r - 2 * f.r + f.a * f.a;
    const k1 = dr <= 0 ? (f.h * f.h * C - P * P) / (f.rho * (q * P - f.h * dr)) : (f.h * dr + q * P) / (f.rho * D);
    return [E + f.al * k1, k1, dth / f.rho, (l + f.al * f.a * f.s * k1) / f.h];
  },
  /* 纯洛伦兹推动：把随 u 运动的人测到的分量换回自由落体标架，返回按列排的 4×4 */
  boost(u) {
    const [g, x, y, z] = u, k = 1 / (1 + g), v = [x, y, z], M = [[g, x, y, z]];
    for (let j = 0; j < 3; j++) M.push([v[j], ...v.map((c, i) => (i === j ? 1 : 0) + k * c * v[j])]);
    return M;
  },
};

/* 一条光线，双精度。k：自由落体标架里的光子四动量（到达眼睛时）。逆着时间追。 */
const Geo = {
  start(f, k) {
    const c = Frame.constants(f, k), { a, s, m } = f, Th = c.dth * c.dth, K = Th + (a * c.E * s - c.l) ** 2;
    const N = Math.sqrt(K + 8 * c.E * c.E) || 1;                                      // 归一化，让一步大约是一段固定的转角
    const E = c.E / N, L = c.L / N, Kn = K / (N * N);
    return { a, E, L, K: Kn, J2: Kn + 2 * a * E * L - a * a * E * E, c: a * (a * E - L),
      u: 1 / f.r, v: c.dr / N / (f.r * f.r), n: [s, 0, m], w: [-c.dth / N * m, -c.l / N, c.dth / N * s], N, E0: c.E, L0: c.L };
  },
  /* opts: step 步长；cap 停止的 u；path 是否记录路径；disk(u) 是否挡住 */
  trace(q, o = {}) {
    const { a, E, L, K, J2, c } = q, a2 = a * a, e2 = a2 * E * E, cap = o.cap ?? 1 / Kerr.photon(a), h0 = o.step ?? 0.05, N = o.max ?? 4000;
    const fu = u => 2 * c * u * (E + c * u * u) - K * u * (1 - 3 * u + 2 * a2 * u * u);
    const fn = n => { const t = J2 + 2 * e2 * n[2] * n[2]; return [-t * n[0], -t * n[1], (e2 - t) * n[2]]; };
    const W = (u, v) => v > 0 ? (E + c * u * u + v) / (1 - 2 * u + a2 * u * u) : K * u * u / (E + c * u * u - v);
    const ax = (n, k, s) => [n[0] + k[0] * s, n[1] + k[1] * s, n[2] + k[2] * s];
    const H = (p, dp, r, dr, s, h) => { const t = 1 - s; return t * t * ((1 + 2 * s) * p + s * h * dp) + s * s * ((3 - 2 * s) * r - t * h * dr); };
    let { u, v, n, w } = q, X = 0, D = 0, ang = 0, W0 = W(u, v);
    const hits = [], path = o.path ? [[u, n, X]] : null; let esc = null, state = 'max', steps = 0;
    const rp = Kerr.horizon(a); if (u > 1 / rp && 2 * rp * E - a * L <= 0) return { state: 'hole', hits, path, ang, steps };
    if (u > cap && v > 0) return { state: 'hole', hits, path, ang, steps };
    for (; steps < N; steps++) {
      const h = h0, a1 = fu(u), a2_ = fu(u + h / 2 * v + h * h / 8 * a1), a3 = fu(u + h * v + h * h / 2 * a2_);
      const u1 = u + h * v + h * h / 6 * (a1 + 2 * a2_), v1 = v + h / 6 * (a1 + 4 * a2_ + a3);
      const b1 = fn(n), b2 = fn(ax(ax(n, w, h / 2), b1, h * h / 8)), b3 = fn(ax(ax(n, w, h), b2, h * h / 2));
      const n1 = ax(ax(ax(n, w, h), b1, h * h / 6), b2, h * h / 3), w1 = ax(ax(ax(w, b1, h / 6), b2, 2 * h / 3), b3, h / 6);
      const um = (u + u1) / 2 + h / 8 * (v - v1), vm = 1.5 * (u1 - u) / h - (v + v1) / 4, W1 = W(u1, v1), Wm = W(um, vm);
      const dX0 = -a * (W0 - E), dX1 = -a * (W1 - E), X1 = X - a * h * ((W0 + 4 * Wm + W1) / 6 - E);
      const c0 = Math.max(u, 1e-4), cm = Math.max(um, 1e-4), c1 = Math.max(u1, 1e-4), zm = (n[2] + n1[2]) / 2;
      const D1 = D + h * (E / (c0 * c1) + (W0 / c0 + 4 * Wm / cm + W1 / c1) / 3 + a2 * E * zm * zm);
      if (n[2] * n1[2] < 0) {                                                          // 穿过赤道面（盘面）
        let s = n[2] / (n[2] - n1[2]);
        for (let i = 0; i < 4; i++) { const e = 1e-4, z = H(n[2], w[2], n1[2], w1[2], s, h); s -= z * e / (H(n[2], w[2], n1[2], w1[2], s + e, h) - z); }
        const hu = H(u, v, u1, v1, s, h), x = H(n[0], w[0], n1[0], w1[0], s, h), y = H(n[1], w[1], n1[1], w1[1], s, h), Xs = H(X, dX0, X1, dX1, s, h);
        if (hu > 0) {
          const hit = { u: hu, r: 1 / hu, phi: Math.atan2(y, x) + Xs, ang: ang + s * h, n: [x, y, 0], X: Xs };
          hit.t = D + timeIn(u, v, u1, v1, s, h); hits.push(hit); 
          if (o.stop && o.stop(hit)) { state = 'disk'; path && path.push([hu, [x, y, 0], Xs]); return done(); }
        }
      }
      if (u1 <= 0) {                                                                   // u = 0 就是无穷远
        let s = u / (u - u1); for (let i = 0; i < 4; i++) { const e = 1e-4, z = H(u, v, u1, v1, s, h); s -= z * e / (H(u, v, u1, v1, s + e, h) - z); }
        const p = [0, 1, 2].map(i => H(n[i], w[i], n1[i], w1[i], s, h)), Xs = H(X, dX0, X1, dX1, s, h), C = Math.cos(Xs), S = Math.sin(Xs);
        esc = [p[0] * C - p[1] * S, p[0] * S + p[1] * C, p[2]]; ang += s * h; state = 'sky'; path && path.push([1e-3, p, Xs]); return done();
      }
      u = u1; v = v1; n = n1; w = w1; X = X1; D = D1; W0 = W1; ang += h; path && path.push([u, n, X]);
      if (u > cap && v > 0) { state = 'hole'; return done(); }
    }
    return done();
    function timeIn(ua, va, ub, vb, s, h) {                                            // 从步首到 s 的坐标时，和整步同一套求积
      const us = H(ua, va, ub, vb, s, h), ha = s * h, e = 1e-3, vs = (H(ua, va, ub, vb, s + e, h) - H(ua, va, ub, vb, s - e, h)) / (2 * e * h);
      const m = H(ua, va, ub, vb, s / 2, h), vm = (H(ua, va, ub, vb, s / 2 + e, h) - H(ua, va, ub, vb, s / 2 - e, h)) / (2 * e * h);
      return ha * (E / (ua * us) + (W(ua, va) / ua + 4 * W(m, vm) / m + W(us, vs) / us) / 3);
    }
    function done() { return { state, hits, esc, path, ang, steps }; }
  },
};

/* 自由下落的镜头：有质量粒子的测地线，Mino 参数 + 双精度 RK4。proper = 自己表上的时间，T = 内行坐标时 */
const Fall = {
  start(a, r, th) {
    const f = Frame.make(a, r, th), k = Frame.hover(f), c = Frame.constants(f, k);
    const C = c.dth ** 2 + (a * c.E * f.s - c.l) ** 2 + (a * f.m) ** 2;                 // 卡特常数（含质量）
    return { a, E: c.E, L: c.L, C, r, vr: 0, th, vth: 0, phi: 0, T: 0, tau: 0 };
  },
  rhs(s, y) {                                                                          // y = r, vr, θ, vθ, φ, T, τ
    const { a, E, L, C } = s, [r, vr, th, vth] = y, D = r * r - 2 * r + a * a, P = E * (r * r + a * a) - a * L, S = Math.sin(th), m = Math.cos(th);
    const W = vr <= 0 ? (C + r * r) / (P - vr) : (P + vr) / D;
    return [vr, 2 * r * E * P - (r - 1) * (C + r * r) - r * D, vth, a * a * (E * E - 1) * -S * m + L * L * m / (S * S * S), L / (S * S) - a * E + a * W, a * L - a * a * E * S * S + P + 2 * r * W, r * r + a * a * m * m];
  },
  step(s, dtau) {                                                                      // 推进 dtau 的固有时
    let left = dtau; const y = [s.r, s.vr, s.th, s.vth, s.phi, s.T, s.tau];
    const add = (p, k, h) => p.map((v, i) => v + k[i] * h);
    for (let i = 0; i < 400 && left > 1e-12 && y[0] > 0.02; i++) {
      const sig = y[0] ** 2 + (s.a * Math.cos(y[2])) ** 2, h = Math.min(left / sig, 0.02 / Math.sqrt(y[0]), 0.02);
      const k1 = Fall.rhs(s, y), k2 = Fall.rhs(s, add(y, k1, h / 2)), k3 = Fall.rhs(s, add(y, k2, h / 2)), k4 = Fall.rhs(s, add(y, k3, h));
      const t0 = y[6]; for (let j = 0; j < 7; j++) y[j] += h / 6 * (k1[j] + 2 * k2[j] + 2 * k3[j] + k4[j]);
      left -= y[6] - t0;
    }
    [s.r, s.vr, s.th, s.vth, s.phi, s.T, s.tau] = y; return s;
  },
  frame(s) { const f = Frame.make(s.a, s.r, s.th); return [f, Frame.particle(f, s.E, s.L / f.s, Math.min(s.vr, 0), s.vth)]; },
};
