// 读回显卡（这里是 Mesa 软件显卡）追踪结果，和双精度小步长逐条比较
import {WebGL2} from './gl.mjs'; import {unpackDir,half,asF} from './lib.mjs'; import {Renderer,makeView,pixelRay,Geo,Kerr,D} from './shot.mjs';
const g=new WebGL2(64,64),R=new Renderer(g); const pct=(v,p)=>{v=[...v].sort((a,b)=>a-b);return v[Math.min(v.length-1,Math.floor(p*v.length))]};
export function readG(R,V,w,h,step,ss){const g=R.gl;R.setSpin(V.f.a);const B=R.gbuf(w,h);R.trace(V,B,w,h,0,h,step,ss);const o=[];g.bindFramebuffer(36160,B.f);for(const i of [0,1]){g.readBuffer(g.COLOR_ATTACHMENT0+i);const b=new Uint32Array(w*h*4);g.readPixels(0,0,w,h,g.RGBA_INTEGER,g.UNSIGNED_INT,b);o.push(b);}g.readBuffer(g.COLOR_ATTACHMENT0);R.free(B);return o;}
if(process.argv[1].endsWith("gpu.mjs"))for(const step of [.2,.15]) for(const [a,r,th] of [[0,28,1.4],[.9,28,1.41],[.998,28,1.2],[.9,6,1.3],[.6,120,.4]]){
  const w=64,h=128,V={...makeView({a,r,th,half:r>50?.09:r<10?1:.36},w/h),...D},[A,B]=readG(R,V,w,h,step,1); const ed=[],er=[],ep=[],et=[]; let mis=0,n=0; const pix=2*V.fx/w/8;
  for(let y=0;y<h;y+=3)for(let x=0;x<w;x+=3){const i=(y*w+x)*4,t=Geo.trace(pixelRay(V,(x+.5)/w,(y+.5)/h),{step:.02});n++;const N=A[i]>>>30,st=(A[i+1]>>>30)&1;
    if((st===1)!==(t.state==='sky')){mis++;continue}
    if(st===1){const d=unpackDir(A[i],A[i+1]);ed.push(Math.hypot(...d.map((v,k)=>v-t.esc[k])));}
    const T=[half(B[i]&0xffff),half(B[i]>>>16)];
    [[A[i+2],A[i+3]],[B[i+2],B[i+3]]].forEach((p,k)=>{const h=t.hits[k];if(!h||h.r>19||h.r<Kerr.isco(a)||N<=k)return;const X=asF(p[0]),Y=asF(p[1]),u=Math.hypot(X,Y);er.push(Math.abs(1/u-h.r));let dp=Math.atan2(Y,X)-h.phi;dp=Math.abs(((dp+Math.PI)%(2*Math.PI)+2*Math.PI)%(2*Math.PI)-Math.PI);ep.push(dp);et.push(Math.abs(T[k]-h.t));});}
  const f=v=>v.length?`${pct(v,.5).toExponential(1)}/${pct(v,.95).toExponential(1)}/${pct(v,1).toExponential(1)}`:'-';
  console.log(`step ${step} a=${a} r=${r}: rays ${n} class-mismatch ${mis} | sky dir ${f(ed)} rad | r ${f(er)} | φ ${f(ep)} | t ${f(et)}`);
}
