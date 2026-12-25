import {readFileSync} from 'fs'; import vm from 'vm'; import {WebGL2} from './gl.mjs';
export const SRC=new URL('../../src/',import.meta.url);
export function load(files,names){const c=vm.createContext({Math,console,Float32Array,Uint32Array,Uint8Array,performance});vm.runInContext(files.map(f=>readFileSync(new URL(f,SRC),'utf8')).join('\n')+`;globalThis.__x={${names.join(',')}}`,c);return c.__x;}
export function prog(g,vs,fs){const p=g.createProgram();for(const [t,s] of [[g.VERTEX_SHADER,vs],[g.FRAGMENT_SHADER,fs]]){const h=g.createShader(t);g.shaderSource(h,s);g.compileShader(h);if(!g.getShaderParameter(h,g.COMPILE_STATUS))throw Error(g.getShaderInfoLog(h)+'\n'+s.split('\n').map((l,i)=>i+1+': '+l).join('\n').slice(0,200));g.attachShader(p,h);}g.linkProgram(p);if(!g.getProgramParameter(p,g.LINK_STATUS))throw Error(g.getProgramInfoLog(p));p.u=new Proxy({},{get:(o,k)=>o[k]??=g.getUniformLocation(p,k)});return p;}
export const unpackDir=(u,v)=>{const s=q=>(q&4194303)/4194303*2-1;let x=s(u),y=s(v),z=1-Math.abs(x)-Math.abs(y);if(z<0){const a=x;x=(1-Math.abs(y))*(x<0?-1:1);y=(1-Math.abs(a))*(y<0?-1:1);}const l=Math.hypot(x,y,z);return [x/l,y/l,z/l];};
export const half=h=>{const s=h&0x8000?-1:1,e=(h>>10)&31,m=h&1023;return s*(e?2**(e-15)*(1+m/1024):2**-14*m/1024);};
const fb=new Float32Array(1),ub=new Uint32Array(fb.buffer); export const asF=u=>(ub[0]=u,fb[0]);
