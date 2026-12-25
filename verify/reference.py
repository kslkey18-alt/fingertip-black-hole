"""独立参照：Kerr–Schild 直角坐标里的哈密顿方程，SciPy DOP853（rtol 1e-12）。
和网页里的算法没有共用任何公式（坐标、方程、积分器都不同）。"""
import json, sys, numpy as np
from scipy.integrate import solve_ivp
from multiprocessing import Pool

def geom(X, a):
    x, y, z = X; b = x*x + y*y + z*z - a*a
    r = np.sqrt((b + np.sqrt(b*b + 4*a*a*z*z))/2); return r
def rhs(lam, Y, a):
    x, y, z, t, px, py, pz = Y; E = rhs.E; pt = -E
    r = geom((x, y, z), a); D = r*r + a*a; S = r*r + a*a*z*z/(r*r)
    f = 2*r/S; lx, ly, lz = (r*x + a*y)/D, (r*y - a*x)/D, z/r
    lp = -pt + lx*px + ly*py + lz*pz                      # l^mu p_mu, l^t = -1
    dr = np.array([r*x/S, r*y/S, z*D/(r*S)])
    dS = 2*r*dr - 2*a*a*z*z/r**3*dr + np.array([0, 0, 2*a*a*z/(r*r)])
    df = 2*dr/S - 2*r/S**2*dS
    dlx = (dr*x + np.array([r, a, 0]))/D - (r*x + a*y)/D**2*2*r*dr
    dly = (dr*y + np.array([-a, r, 0]))/D - (r*y - a*x)/D**2*2*r*dr
    dlz = np.array([0, 0, 1/r]) - z/r**2*dr
    dlp = dlx*px + dly*py + dlz*pz
    dp = 0.5*df*lp**2 + f*lp*dlp
    return [px - f*lp*lx, py - f*lp*ly, pz - f*lp*lz, -pt + f*lp, *dp]
def one(o):
    a, r, th, E, L = o['a'], o['r'], o['th'], o['E'], o['L']
    D = r*r - 2*r + a*a; S = r*r + (a*np.cos(th))**2
    pr = o['dr']/D - a*L/D + 2*r*E/D; pth = o['dth']      # 换到内行 Kerr–Schild
    s, c = np.sin(th), np.cos(th); X = np.array([r*s, a*s, r*c])
    J = np.array([[s, 0, c], [r*c, a*c, -r*s], [-a*s, r*s, 0]])   # d(x,y,z)/d(r,th,ph), ph=0
    p = np.linalg.solve(J, [pr, pth, L])
    # 度规检查：观察者频率与角度
    rhs.E = E; rp = 1 + np.sqrt(1 - a*a)
    ev1 = lambda l, Y, a: geom(Y[:3], a) - rp*1.0005; ev1.terminal = True
    ev2 = lambda l, Y, a: np.linalg.norm(Y[:3]) - 1e9; ev2.terminal = True
    ev3 = lambda l, Y, a: Y[2]
    sol = solve_ivp(rhs, [0, -1e12], [*X, 0, *p], method='DOP853', rtol=1e-12, atol=1e-13, args=(a,), events=[ev1, ev2, ev3], first_step=1e-3)
    hits = []
    for Y in sol.y_events[2]:
        rr = geom(Y[:3], a); 
        if rr < 1e6: hits.append([rr, np.arctan2(Y[1], Y[0]) - np.arctan2(a, rr), -Y[3]])
    e = None
    if len(sol.t_events[1]):
        Y = sol.y[:, -1]; rr = geom(Y[:3], a); ph = np.arctan2(Y[1], Y[0]) - np.arctan2(a, rr); m = Y[2]/rr
        e = [np.sqrt(1-m*m)*np.cos(ph), np.sqrt(1-m*m)*np.sin(ph), m]
    return dict(state='sky' if e else 'hole', esc=e, hits=hits, ok=bool(sol.status == 1))
if __name__ == '__main__':
    R = json.load(open(sys.argv[1]))
    with Pool(4) as P: out = P.map(one, R, chunksize=4)
    json.dump(out, open(sys.argv[2], 'w')); print('参照光线', len(out), '条，全部正常结束' if all(o['ok'] for o in out) else '有未结束的')
