// 在 jsdom 里跑整页真实代码：WebGL2 → Mesa，2D 画布 → napi canvas，时间和手势由测试推进
import {JSDOM,VirtualConsole} from 'jsdom'; import {readFileSync,writeFileSync} from 'fs'; import {createCanvas} from '@napi-rs/canvas'; import {WebGL2} from './gl.mjs'; import {save} from './shot.mjs';
export function open(cssW,cssH,{dpr=2,calm=false,noext,nogl=false,html=new URL('../../index.html',import.meta.url)}={}){
  const vc=new VirtualConsole(),errors=[];vc.on('jsdomError',e=>errors.push(e.detail?.stack||e.message));vc.on('error',(...a)=>errors.push(a.map(String).join(' ')));vc.on('log',(...a)=>console.log('[page]',...a));
  let now=1000,raf=[],id=0,timers=[];const st={};
  const dom=new JSDOM(readFileSync(html,'utf8'),{runScripts:'dangerously',virtualConsole:vc,beforeParse(w){
    Object.defineProperty(w,'innerWidth',{get:()=>cssW,configurable:true});Object.defineProperty(w,'innerHeight',{get:()=>cssH,configurable:true});Object.defineProperty(w,'devicePixelRatio',{get:()=>dpr});
    w.matchMedia=q=>({matches:q.includes('reduced-motion')?calm:false,addEventListener(){}});w.requestAnimationFrame=f=>{raf.push(f);return ++id};w.setTimeout=(f,t=0)=>{timers.push([now+t,f]);return ++id};Object.defineProperty(w.performance,'now',{value:()=>now});
    const P=w.HTMLCanvasElement.prototype;let gl=null;P.getContext=function(t){if(t==='webgl2'){if(nogl)return null;if(!gl){gl=new WebGL2(this.width,this.height,{noext});st.gl=gl;st.canvas=this;
        for(const k of ['width','height']){let v=this[k];Object.defineProperty(this,k,{get:()=>v,set:x=>{v=x;gl._res(this.width,this.height)},configurable:true});}}return gl;}
      this._c??=createCanvas(this.width,this.height);return this._c.getContext('2d');};
    P.setPointerCapture=()=>{};w.Element.prototype.getBoundingClientRect=function(){return this.id==='view'?{left:0,top:0,width:cssW,height:cssH}:{left:0,top:0,width:0,height:0}};
  }});
  const w=dom.window,d=w.document;Object.assign(st,{dom,w,d,errors,now:()=>now});
  st.step=(n=1,ms=16.7)=>{for(let i=0;i<n;i++){now+=ms;const T=timers.filter(t=>t[0]<=now);timers=timers.filter(t=>t[0]>now);T.forEach(t=>t[1]());const r=raf;raf=[];r.forEach(f=>f(now));}};
  st.ptr=(type,x,y,pid=1)=>st.canvas.dispatchEvent(new w.PointerEvent(type,{clientX:x,clientY:y,pointerId:pid,pointerType:'touch',bubbles:true,cancelable:true,isPrimary:pid===1}));
  st.click=id=>d.getElementById(id).dispatchEvent(new w.MouseEvent('click',{bubbles:true}));
  st.shot=f=>{save(st.gl,st.gl.drawingBufferWidth,st.gl.drawingBufferHeight,f+'.png');};
  st.text=id=>d.getElementById(id).textContent.trim();st.hidden=id=>d.getElementById(id).hidden;
  // 把当前 DOM 存成静态页，画布换成截图，供排版引擎出图
  st.dump=f=>{st.shot(f+'-gl');const c=d.documentElement.cloneNode(true);c.querySelectorAll('script').forEach(s=>s.remove());const v=c.querySelector('#view'),im=d.createElement('img');im.id='view';im.setAttribute('src',f+'-gl.png');v.replaceWith(im);
    const rm=c.querySelector('#rayMap'),src=d.getElementById('rayMap');if(rm&&src._c){writeFileSync(f+'-ray.png',src._c.toBuffer('image/png'));const i2=d.createElement('img');i2.id='rayMap';i2.setAttribute('src',f+'-ray.png');rm.replaceWith(i2);}
    writeFileSync(f+'.html','<!DOCTYPE html>'+c.outerHTML.replace(/<(\/?)button/g,'<$1x-btn').replace(/(^|[\s,}])button(?=[\s{:[,])/gm,'$1x-btn'));};
  return st;}
