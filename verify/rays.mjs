import {load} from './harness/lib.mjs'; import {writeFileSync} from 'fs';
const {Kerr,Frame,Geo}=load(['physics.js'],['Kerr','Frame','Geo']);
let sd=7; const rnd=()=>(sd=(sd*16807)%2147483647)/2147483647; const out=[];
const cfg=[[0,26],[0.5,12],[0.9,26],[0.9,5],[0.998,20],[0.998,3]];
for(const [a,r] of cfg) for(let j=0;j<40;j++){
  const th=Math.acos(2*rnd()-1)*.94+.09, f=Frame.make(a,r,th), M=Frame.boost(Frame.hover(f));
  // aim mostly near the hole
  const sc=Math.min(1.2,9/r), x=(2*rnd()-1)*sc,y=(2*rnd()-1)*sc,z=1,l=Math.hypot(x,y,z); const dir=[-z/l,-y/l,x/l]; // looking dir in (r,θ,φ)
  const kl=[1,-dir[0],-dir[1],-dir[2]], k=[0,1,2,3].map(i=>kl.reduce((s,v,c)=>s+M[c][i]*v,0));
  const c=Frame.constants(f,k), q=Geo.start(f,k), ref={a,r,th,dir,E:c.E,L:c.L,dr:c.dr,dth:c.dth,res:{}};
  for(const step of [.2,.15,.1,.05,.01]){const t=Geo.trace(q,{step,max:20000});ref.res[step]={state:t.state,esc:t.esc,hits:t.hits.map(h=>[h.r,h.phi,h.t]),steps:t.steps,ang:t.ang};}
  out.push(ref);
}
writeFileSync('/tmp/rays.json',JSON.stringify(out)); console.log(out.length, out.slice(0,3).map(o=>JSON.stringify([o.res[.1],o.res[.01]])).join('\n'));
