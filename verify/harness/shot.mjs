import {load} from './lib.mjs'; import {WebGL2} from './gl.mjs'; import {writeFileSync} from 'fs'; import {execFileSync} from 'child_process';
const X=load(['physics.js','shaders.js','renderer.js'],['Kerr','Frame','Geo','Renderer','makeView','pixelRay','Fall']);
export const {Kerr,Frame,Geo,Renderer,makeView,pixelRay,Fall}=X;
export function save(g,w,h,f){const b=new Uint8Array(w*h*4);g.bindFramebuffer(36160,null);g.readPixels(0,0,w,h,g.RGBA,g.UNSIGNED_BYTE,b);const o=Buffer.alloc(w*h*3);for(let y=0;y<h;y++)for(let x=0;x<w;x++)for(let c=0;c<3;c++)o[((h-1-y)*w+x)*3+c]=b[(y*w+x)*4+c];execFileSync('python3',['-c',`import sys;from PIL import Image;Image.frombytes('RGB',(${w},${h}),sys.stdin.buffer.read()).save('${f}')`],{input:o});}
export const D={temp:6800,gain:7,shift:1,seen:1,stars:1,bloom:.16,expo:1,scope:0,fade:1,spots:new Array(16).fill(0),time:200,phi:0,sigma:60};
export function shot(g,R,w,h,C,o,f){R.resize(w,h);const V={...makeView(C,w/h),...D,phi:C.phi||0,...o};R.frame(V,1e9);if(!o?.lowonly)R.frame(V,1e9);save(g,w,h,f);return V;}
