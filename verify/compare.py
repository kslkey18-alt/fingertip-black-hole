"""网页积分器 vs 独立参照（reference.py）逐条光线比较"""
import json, numpy as np
R=json.load(open('/tmp/rays.json')); T=json.load(open('/tmp/ref.json'))
for st in ['0.2','0.15','0.05','0.01']:
    d,r,p,t=[],[],[],[]; bad=0
    for o,k in zip(R,T):
        q=o['res'][st]
        if (q['state']=='sky')!=(k['state']=='sky'): bad+=1; continue
        if k['esc']: d.append(np.linalg.norm(np.subtract(q['esc'],k['esc'])))
        for h,g in zip(q['hits'],k['hits']):
            if g[0]<40: r.append(abs(h[0]/g[0]-1)); x=(h[1]-g[1]+np.pi)%(2*np.pi)-np.pi; p.append(abs(x)); t.append(abs(h[2]-g[2]))
    f=lambda v:f'中位 {np.median(v):.0e} 最大 {max(v):.0e}'
    print(f'步长 {st:<5} 去向判断不一致 {bad}/{len(R)} | 星光方向(弧度) {f(d)} | 盘上落点半径(相对) {f(r)} | 方位角(弧度) {f(p)} | 到达时间(GM/c³) {f(t)}')
