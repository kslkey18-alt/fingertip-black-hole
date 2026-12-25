"""把 measure.json 里的测量值和闭式解（或 mpmath 高精度积分）对照。"""
import json, sys
import numpy as np, mpmath as mp
from scipy.integrate import quad
o = json.load(open('/tmp/measure.json')); mp.mp.dps = 25
def line(name, err, n, note=''): print(f'{name:<46}{n:>4} 项   最大相对误差 {err:.1e}   {note}')
rph = lambda a, s=1: 2*(1 + np.cos(2/3*np.arccos(-s*a)))
def isco(a):
    z1 = 1 + np.cbrt(1-a*a)*(np.cbrt(1+a) + np.cbrt(1-a)); z2 = np.sqrt(3*a*a + z1*z1); return 3 + z2 - np.sqrt((3-z1)*(3+z1+2*z2))
def xi(r, a): return (r*r*(3-r) - a*a*(r+1))/(a*(r-1))
def eta(r, a): return r**3*(4*a*a - r*(r-3)**2)/(a*a*(r-1)**2)
# 1 黑影轮廓：Bardeen 临界曲线。已知 L 求球形光轨半径，再比 Carter 常数
e = []
for s in o['shadow']:
    a, L, K = s['a'], s['L'], s['K']
    if a == 0: e.append(abs(np.sqrt(K)/np.sqrt(27) - 1)); continue
    lo, hi = rph(a), rph(a, -1)
    for _ in range(200):
        m = (lo+hi)/2; lo, hi = (m, hi) if xi(m, a) > L else (lo, m)
    r = (lo+hi)/2; Kt = eta(r, a) + (L-a)**2; e.append(abs(np.sqrt(K)/np.sqrt(Kt) - 1))
line('黑影轮廓（自转 0、0.5、0.9、0.998，多个倾角）', max(e), len(e), '对照 Bardeen 临界曲线；双精度')
e = []; print('  显卡单精度、画面实际步长下的影子边缘 L/E：')
for s in o['gpuShadow']:
    a, b = s['a'], s['b']; t = np.sqrt(27) if a == 0 else xi(rph(a, 1 if b > 0 else -1), a); e.append(abs(abs(b)/abs(t) - 1)); print(f'    自转 {a:<6} 理论 {t:9.5f}   测得 {np.sign(t)*abs(b):9.5f}   相对误差 {e[-1]:.1e}')
line('影子边缘（着色器）', max(e), len(e))
# 2 偏折角：精确椭圆积分
def swept(b, r):
    u0 = mp.mpf(1)/r; f = lambda u: 1/mp.mpf(b)**2 - u*u + 2*u**3; u1 = min(x.real for x in mp.polyroots([2, -1, 0, 1/mp.mpf(b)**2], maxsteps=200, extraprec=200) if abs(x.imag) < 1e-15 and x.real > 0)
    g = lambda s: 2*s/mp.sqrt(f(u1 - s*s))
    return mp.quad(g, [0, mp.sqrt(u1)/2, mp.sqrt(u1)]) + mp.quad(g, [0, mp.sqrt(u1)/2, mp.sqrt(u1-u0)])
e = []; print('  不自转时的偏折角：')
for s in o['bend']:
    beta = np.arcsin(s['b']/s['r']); t = float(mp.re(swept(s['b'], s['r']))) - np.pi + beta; m = s['swept'] - np.pi + beta; e.append(abs(m/t - 1)); print(f"    b = {s['b']:9.3f}   精确 {np.degrees(t):12.6f}°   测得 {np.degrees(m):12.6f}°   一阶近似 4/b = {np.degrees(4/s['b']):10.6f}°")
line('偏折角', max(e), len(e), '对照椭圆积分')
# 3 最内稳定圆轨道
e = []
for s in o['isco']: t = isco(s['a']); e.append(abs(s['r']/t - 1)); print(f"    自转 {s['a']:<6} 理论 {t:.5f}   测得 {s['r']:.5f}")
line('最内稳定圆轨道', max(e), len(e), '对照 Bardeen–Press–Teukolsky')
# 4 下落固有时：摆线解
e = []
for s in o['fall']:
    r0 = s['r0']
    for r, t in s['t']: et = np.arccos(2*r/r0 - 1); th = np.sqrt(r0**3/8)*(et + np.sin(et)); e.append(abs(t/th - 1))
line('自由下落的固有时（到 r=6、2、1）', max(e), len(e), '对照摆线解')
# 5 频移：用度规分量直接算 -p·u
e = []
for s in o['g']:
    a, r = s['a'], s['r']; Om = 1/(r**1.5 + a); gtt, gtp, gpp = -(1-2/r), -2*a/r, r*r + a*a + 2*a*a/r; ut = 1/np.sqrt(-(gtt + 2*Om*gtp + Om*Om*gpp)); e.append(abs(s['g']*ut*(s['E'] - Om*s['L']) - 1))
line('盘的频移因子 g', max(e), len(e), '对照度规直接计算')
# 6 通量：Page–Thorne 的积分式
def flux(r, a):
    E = lambda x: (1-2/x+a/x**1.5)/np.sqrt(1-3/x+2*a/x**1.5); L = lambda x: np.sqrt(x)*(1-2*a/x**1.5+a*a/x**2)/np.sqrt(1-3/x+2*a/x**1.5); Om = lambda x: 1/(x**1.5+a)
    d = lambda f, x: (f(x-2*h)-8*f(x-h)+8*f(x+h)-f(x+2*h))/(12*h); h = 1e-4*r; h = 1e-4
    I = quad(lambda x: (E(x)-Om(x)*L(x))*d(L, x), isco(a), r, epsabs=1e-13, epsrel=1e-11)[0]; return -d(Om, r)/(E(r)-Om(r)*L(r))**2*I/r
e = []
for a in sorted({s['a'] for s in o['flux']}):
    q = [(s['f'], flux(s['r'], a)) for s in o['flux'] if s['a'] == a]; k = q[2][0]/q[2][1]; e += [abs(f/t/k - 1) for f, t in q]
line('盘的辐射通量曲线（归一化后）', max(e), len(e), '对照 Page–Thorne 积分式')
# 7 落体者看到的影子：b = r sinψ/(1 − √(2/r) cosψ) = 3√3
e = []
for s in o['fallShadow']:
    r = s['r']; f = lambda p: r*np.sin(p) - np.sqrt(27)*(1 - np.sqrt(2/r)*np.cos(p)); lo, hi = 1e-3, np.pi/2 + .5
    import scipy.optimize as so
    g = np.linspace(1e-3, 3, 4000); v = f(g); i = np.where(np.sign(v[1:]) != np.sign(v[:-1]))[0]; rt = [so.brentq(f, g[k], g[k+1]) for k in i] or [so.minimize_scalar(lambda p: abs(f(p)), bounds=(.3, 1), method='bounded', options=dict(xatol=1e-12)).x];   # r=3 处是重根
    t = min(rt, key=lambda x: abs(x - s['psi'])); e.append(abs(s['psi']/t - 1)); print(f"    r = {r:<4} 影子半张角 理论 {np.degrees(t):7.3f}°   测得 {np.degrees(s['psi']):7.3f}°")
line('自由落体者看到的影子（r=6 到视界内 r=1）', max(e), len(e))
