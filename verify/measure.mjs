// 用网页里的同一份代码测量，结果写成 JSON，由 theory.py 对照闭式解
import {WebGL2} from './harness/gl.mjs'; import {unpackDir} from './harness/lib.mjs'; import {writeFileSync} from 'fs';
import {Renderer,makeView,pixelRay,Geo,Kerr,Fall,Frame,D} from './harness/shot.mjs'; import {readG} from './harness/gpu.mjs';
const o={},SK=(A,i)=>(A[i*4+1]>>>30)&1,g=new WebGL2(64,64),R=new Renderer(g);
// 1 黑影边缘：双精度积分器二分；θ0、方位角 → (L/E, K/E²)
o.shadow=[];for(const [a,inc] of [[0,60],[.5,90],[.9,90],[.9,60],[.9,17],[.998,90],[.998,30]])for(let k=0;k<12;k++){const V=makeView({a,r:200,th:inc*Math.PI/180,half:.06},1),an=(k+.5)/12*2*Math.PI;let lo=0,hi=.7;for(let i=0;i<46;i++){const m=(lo+hi)/2;Geo.trace(pixelRay(V,.5+m*Math.cos(an),.5+m*Math.sin(an)),{step:.05}).state==='sky'?hi=m:lo=m;}
  const q=pixelRay(V,.5+lo*Math.cos(an),.5+lo*Math.sin(an));o.shadow.push({a,inc,L:q.L/q.E,K:q.K/q.E/q.E});}
// 2 同样的边缘，由显卡程序按画面的精细档步长（0.15）来判
o.gpuShadow=[];for(const [a,sg,g0] of [[0,1,5.19615],[.5,1,4.096],[.5,-1,6.138],[.9,1,2.8444],[.9,-1,6.8323],[.998,1,2.12],[.998,-1,6.998]]){const n=2048,si=g0*Math.sqrt(1-2/40)/40;let c=-sg*si/Math.sqrt(1-si*si),w=Math.abs(c)*.2,b=NaN;for(let k=0;k<3;k++){const v=makeView({a,r:40,th:Math.PI/2,half:w,ox:c},1);v.fy=1e-7;v.hole=[.5,.5];Object.assign(v,D);const [A]=readG(R,v,n,1,.15,1);let i=1;for(;i<n&&SK(A,i)===SK(A,i-1);i++);const q=pixelRay(v,i/n,.5);b=q.L0/q.E0;c=v.fx*(2*i/n-1)+v.ox;w/=40;}o.gpuShadow.push({a,b});}
// 3 偏折角：不自转，镜头在 1e6 处（双精度）；显卡在 4000 处
o.bend=[];for(const b of [5.25,5.5,6,8,10,20,50,100,1000]){const r=1e6,V=makeView({a:0,r,th:Math.PI/2,half:1e-3},1);let lo=0,hi=.02;for(let i=0;i<60;i++){const m=(lo+hi)/2;const q=pixelRay({...V,fx:1,fy:1},.5+m/2,.5);Math.abs(q.L0/q.E0)<b?lo=m:hi=m;}const q=pixelRay({...V,fx:1,fy:1},.5+lo/2,.5),t=Geo.trace(q,{step:.01,max:1e5,path:true});let s=0;for(let i=1;i<t.path.length;i++){const u=t.path[i-1][1],v=t.path[i][1];s+=Math.atan2(u[0]*v[1]-u[1]*v[0],u[0]*v[0]+u[1]*v[1]);}o.bend.push({b:Math.abs(q.L0/q.E0),r,swept:Math.abs(s)});}
// 4 最内稳定圆轨道：给圆轨道一个极小扰动，看它会不会掉下去
const En=(r,q)=>(1-2/r+q/r**1.5)/Math.sqrt(1-3/r+2*q/r**1.5),Lz=(r,q)=>Math.sqrt(r)*(1-2*q/r**1.5+q*q/(r*r))/Math.sqrt(1-3/r+2*q/r**1.5);
o.isco=[0,.5,.9,.998].map(a=>{let lo=Kerr.photon(a)*1.02,hi=9;const drop=r=>{const e=En(r,a),l=Lz(r,a),s={a,E:e,L:l,C:(l-a*e)**2},h=.04/Math.sqrt(9/r);let y=[r*(1-1e-7),0];const f=z=>Fall.rhs(s,[z[0],z[1],Math.PI/2,0,0,0,0]).slice(0,2),A=(y,k,h)=>[y[0]+k[0]*h,y[1]+k[1]*h];for(let i=0;i<20000;i++){const k1=f(y),k2=f(A(y,k1,h/2)),k3=f(A(y,k2,h/2)),k4=f(A(y,k3,h));y=y.map((v,j)=>v+h/6*(k1[j]+2*k2[j]+2*k3[j]+k4[j]));if(y[0]<r*.97)return true;}return false;};for(let i=0;i<22;i++){const m=(lo+hi)/2;drop(m)?lo=m:hi=m;}return {a,r:(lo+hi)/2};});
// 5 自由下落的固有时（不自转，从静止放手）
o.fall=[9,14,30].map(r0=>{const s=Fall.start(0,r0,1.1),t=[];for(const r of [6,2,1]){let p=s.r,l=s.tau;while(s.r>r){p=s.r;l=s.tau;Fall.step(s,.004);}t.push([r,l+(s.tau-l)*(p-r)/(p-s.r)]);}return {r0,t};});
// 6 频移：薄盘 g；7 盘的辐射通量曲线
o.g=[];for(const a of [0,.9])for(const inc of [0.001,60])for(const x of [.62,.75,.9]){const V=makeView({a,r:1e5,th:inc*Math.PI/180,half:2e-4},1),q=pixelRay(V,x,.5),t=Geo.trace(q,{step:.05}),h=t.hits[0];if(h)o.g.push({a,inc,r:h.r,E:q.E0,L:q.L0,g:Kerr.gEL(h.r,a,q.E0,q.L0)});}
o.flux=[];for(const a of [0,.5,.9,.998])for(const k of [1.2,1.6,2.5,5,12])o.flux.push({a,r:Kerr.isco(a)*k,f:Kerr.flux(Kerr.isco(a)*k,a)});
// 8 自由落体者（无穷远静止下落，a=0）看到的黑影张角，视界内外
o.fallShadow=[6,3,2,1.5,1].map(r=>{const f=Frame.make(0,r,Math.PI/2);let lo=0,hi=Math.PI;for(let i=0;i<50;i++){const m=(lo+hi)/2;Geo.trace(Geo.start(f,[1,Math.cos(m),0,Math.sin(m)]),{step:.04}).state==='sky'?hi=m:lo=m;}return {r,psi:lo};});
writeFileSync('/tmp/measure.json',JSON.stringify(o));console.log('测量完成，显卡：',g.renderer);
