// Minimal WebGL2 context on top of Mesa's GLES 3 (EGL surfaceless, llvmpipe) so the page's own code can run without a browser.
import koffi from 'koffi';
process.env.EGL_PLATFORM='surfaceless'; process.env.LIBGL_ALWAYS_SOFTWARE='1';
const egl=koffi.load('libEGL.so.1'), gles=koffi.load('libGLESv2.so.2');
const E={ gd:egl.func('void* eglGetDisplay(intptr_t)'), init:egl.func('int eglInitialize(void*, void*, void*)'), bind:egl.func('int eglBindAPI(uint32_t)'),
 choose:egl.func('int eglChooseConfig(void*, int32_t*, _Out_ void**, int, _Out_ int*)'), ctx:egl.func('void* eglCreateContext(void*, void*, void*, int32_t*)'),
 cur:egl.func('int eglMakeCurrent(void*, void*, void*, void*)'), err:egl.func('int eglGetError()')};
const sig={
 glGetString:'const char* glGetString(uint32_t)', glGetError:'uint32_t glGetError()', glEnable:'void glEnable(uint32_t)', glDisable:'void glDisable(uint32_t)',
 glCreateShader:'uint32_t glCreateShader(uint32_t)', glShaderSource:'void glShaderSource(uint32_t,int,const char**,void*)', glCompileShader:'void glCompileShader(uint32_t)',
 glGetShaderiv:'void glGetShaderiv(uint32_t,uint32_t,_Out_ int*)', glGetProgramiv:'void glGetProgramiv(uint32_t,uint32_t,_Out_ int*)',
 glGetShaderInfoLog:'void glGetShaderInfoLog(uint32_t,int,_Out_ int*,void*)', glGetProgramInfoLog:'void glGetProgramInfoLog(uint32_t,int,_Out_ int*,void*)',
 glCreateProgram:'uint32_t glCreateProgram()', glAttachShader:'void glAttachShader(uint32_t,uint32_t)', glLinkProgram:'void glLinkProgram(uint32_t)', glUseProgram:'void glUseProgram(uint32_t)',
 glDeleteShader:'void glDeleteShader(uint32_t)', glGetUniformLocation:'int glGetUniformLocation(uint32_t,const char*)', glGetActiveUniform:'void glGetActiveUniform(uint32_t,uint32_t,int,_Out_ int*,_Out_ int*,_Out_ uint32_t*,void*)',
 glUniform1i:'void glUniform1i(int,int)', glUniform1f:'void glUniform1f(int,float)', glUniform2f:'void glUniform2f(int,float,float)', glUniform3f:'void glUniform3f(int,float,float,float)', glUniform4f:'void glUniform4f(int,float,float,float,float)',
 glUniform1fv:'void glUniform1fv(int,int,const float*)', glUniform2fv:'void glUniform2fv(int,int,const float*)',glUniform3fv:'void glUniform3fv(int,int,const float*)',glUniform4fv:'void glUniform4fv(int,int,const float*)',
 glUniformMatrix4fv:'void glUniformMatrix4fv(int,int,uint8_t,const float*)', glUniformMatrix3fv:'void glUniformMatrix3fv(int,int,uint8_t,const float*)',
 glGenTextures:'void glGenTextures(int,_Out_ uint32_t*)', glBindTexture:'void glBindTexture(uint32_t,uint32_t)', glActiveTexture:'void glActiveTexture(uint32_t)', glTexParameteri:'void glTexParameteri(uint32_t,uint32_t,int)', glTexParameterf:'void glTexParameterf(uint32_t,uint32_t,float)',
 glTexImage2D:'void glTexImage2D(uint32_t,int,int,int,int,int,uint32_t,uint32_t,const void*)', glTexStorage2D:'void glTexStorage2D(uint32_t,int,uint32_t,int,int)', glTexSubImage2D:'void glTexSubImage2D(uint32_t,int,int,int,int,int,uint32_t,uint32_t,const void*)', glGenerateMipmap:'void glGenerateMipmap(uint32_t)', glDeleteTextures:'void glDeleteTextures(int,const uint32_t*)', glPixelStorei:'void glPixelStorei(uint32_t,int)',
 glGenFramebuffers:'void glGenFramebuffers(int,_Out_ uint32_t*)', glBindFramebuffer:'void glBindFramebuffer(uint32_t,uint32_t)', glFramebufferTexture2D:'void glFramebufferTexture2D(uint32_t,uint32_t,uint32_t,uint32_t,int)', glCheckFramebufferStatus:'uint32_t glCheckFramebufferStatus(uint32_t)', glDrawBuffers:'void glDrawBuffers(int,const uint32_t*)', glDeleteFramebuffers:'void glDeleteFramebuffers(int,const uint32_t*)', glInvalidateFramebuffer:'void glInvalidateFramebuffer(uint32_t,int,const uint32_t*)',
 glGenVertexArrays:'void glGenVertexArrays(int,_Out_ uint32_t*)', glBindVertexArray:'void glBindVertexArray(uint32_t)',
 glViewport:'void glViewport(int,int,int,int)', glScissor:'void glScissor(int,int,int,int)', glClearColor:'void glClearColor(float,float,float,float)', glClear:'void glClear(uint32_t)', glClearBufferuiv:'void glClearBufferuiv(uint32_t,int,const uint32_t*)', glDrawArrays:'void glDrawArrays(uint32_t,int,int)', glReadPixels:'void glReadPixels(int,int,int,int,uint32_t,uint32_t,void*)', glReadBuffer:'void glReadBuffer(uint32_t)', glFinish:'void glFinish()', glFlush:'void glFlush()', glGetIntegerv:'void glGetIntegerv(uint32_t,_Out_ int*)', glBlendFunc:'void glBlendFunc(uint32_t,uint32_t)', glBlitFramebuffer:'void glBlitFramebuffer(int,int,int,int,int,int,int,int,uint32_t,uint32_t)', glIsEnabled:'uint8_t glIsEnabled(uint32_t)', glColorMask:'void glColorMask(uint8_t,uint8_t,uint8_t,uint8_t)' };
const G={}; for(const k in sig) G[k]=gles.func(sig[k]);
import {readFileSync} from 'fs';
const consts={}; for(const f of ['gl3.h','gl31.h']) for(const m of readFileSync('/usr/include/GLES3/'+f,'utf8').matchAll(/#define GL_([A-Z0-9_a-z]+)\s+(0x[0-9A-Fa-f]+|\d+)u?\s/g)) consts[m[1]]=Number(m[2]);
consts.UNPACK_FLIP_Y_WEBGL=0x9240;
export class WebGL2{
  constructor(w,h,opt={}){ // the "canvas" is an RGBA8 framebuffer
    Object.assign(this,consts); this.opt=opt; this.lost=false; this.calls={draw:0};
    const d=E.gd(0); if(!E.init(d,null,null)) throw Error('eglInitialize '+E.err()); E.bind(0x30A0);
    const cfg=[null], n=[0]; E.choose(d,new Int32Array([0x3033,0,0x3040,0x40,0x3038]),cfg,1,n);
    const c=E.ctx(d,n[0]?cfg[0]:null,null,new Int32Array([0x3098,3,0x3038])); if(!c) throw Error('eglCreateContext '+E.err());
    if(!E.cur(d,null,null,c)) throw Error('eglMakeCurrent '+E.err());
    const v=[0]; G.glGenVertexArrays(1,v); G.glBindVertexArray(v[0]);
    this._res(w,h);
    this.renderer=G.glGetString(0x1F01); this.version=G.glGetString(0x1F02);
  }
  _res(w,h){ const t=[0],f=[0]; G.glGenTextures(1,t); G.glBindTexture(3553,t[0]); G.glTexStorage2D(3553,1,consts.RGBA8,w,h); G.glGenFramebuffers(1,f); G.glBindFramebuffer(36160,f[0]); G.glFramebufferTexture2D(36160,36064,3553,t[0],0); this.main=f[0]; this.drawingBufferWidth=w; this.drawingBufferHeight=h; }
  getExtension(n){ if(this.opt.noext&&this.opt.noext.includes(n)) return null; return ({EXT_color_buffer_float:{},EXT_color_buffer_half_float:{},OES_texture_float_linear:{}})[n]||null; }
  isContextLost(){return this.lost}
  getParameter(p){ if(p===0x1F01||p===0x9246) return this.renderer; if(p===0x1F02) return this.version; const o=new Array(4).fill(0); G.glGetIntegerv(p,o); return o[0]; }
  getError(){return G.glGetError()}
  createShader(t){return {id:G.glCreateShader(t),t}}
  shaderSource(s,src){s.src=src; G.glShaderSource(s.id,1,[src],null)} compileShader(s){G.glCompileShader(s.id)}
  getShaderParameter(s,p){const o=[0];G.glGetShaderiv(s.id,p,o);return p===consts.COMPILE_STATUS?!!o[0]:o[0]}
  getShaderInfoLog(s){const b=Buffer.alloc(8192),n=[0];G.glGetShaderInfoLog(s.id,8192,n,b);return b.toString('utf8',0,n[0])}
  createProgram(){return {id:G.glCreateProgram()}} attachShader(p,s){G.glAttachShader(p.id,s.id)} linkProgram(p){G.glLinkProgram(p.id)} deleteShader(s){G.glDeleteShader(s.id)}
  getProgramParameter(p,q){const o=[0];G.glGetProgramiv(p.id,q,o);return q===consts.LINK_STATUS?!!o[0]:o[0]}
  getProgramInfoLog(p){const b=Buffer.alloc(8192),n=[0];G.glGetProgramInfoLog(p.id,8192,n,b);return b.toString('utf8',0,n[0])}
  useProgram(p){G.glUseProgram(p?p.id:0)}
  getActiveUniform(p,i){const b=Buffer.alloc(256),n=[0],s=[0],t=[0];G.glGetActiveUniform(p.id,i,256,n,s,t,b);return {name:b.toString('utf8',0,n[0]),size:s[0],type:t[0]}}
  getUniformLocation(p,n){const l=G.glGetUniformLocation(p.id,n);return l<0?null:{l}}
  uniform1i(l,a){l&&G.glUniform1i(l.l,a)} uniform1f(l,a){l&&G.glUniform1f(l.l,a)} uniform2f(l,a,b){l&&G.glUniform2f(l.l,a,b)} uniform3f(l,a,b,c){l&&G.glUniform3f(l.l,a,b,c)} uniform4f(l,a,b,c,d){l&&G.glUniform4f(l.l,a,b,c,d)}
  uniform1fv(l,v){l&&G.glUniform1fv(l.l,v.length,Float32Array.from(v))} uniform2fv(l,v){l&&G.glUniform2fv(l.l,v.length/2,Float32Array.from(v))} uniform3fv(l,v){l&&G.glUniform3fv(l.l,v.length/3,Float32Array.from(v))} uniform4fv(l,v){l&&G.glUniform4fv(l.l,v.length/4,Float32Array.from(v))}
  uniformMatrix4fv(l,t,v){l&&G.glUniformMatrix4fv(l.l,v.length/16,t?1:0,Float32Array.from(v))} uniformMatrix3fv(l,t,v){l&&G.glUniformMatrix3fv(l.l,v.length/9,t?1:0,Float32Array.from(v))}
  createTexture(){const o=[0];G.glGenTextures(1,o);return {id:o[0]}} bindTexture(t,x){G.glBindTexture(t,x?x.id:0)} activeTexture(u){G.glActiveTexture(u)} texParameteri(a,b,c){G.glTexParameteri(a,b,c)} texParameterf(a,b,c){G.glTexParameterf(a,b,c)}
  texImage2D(t,l,i,w,h,b,f,ty,d){G.glTexImage2D(t,l,i,w,h,b,f,ty,d??null)} texStorage2D(...a){G.glTexStorage2D(...a)} texSubImage2D(...a){G.glTexSubImage2D(...a)} generateMipmap(t){G.glGenerateMipmap(t)} deleteTexture(t){t&&G.glDeleteTextures(1,new Uint32Array([t.id]))} pixelStorei(a,b){ if(a!==0x9240) G.glPixelStorei(a,b)}
  createFramebuffer(){const o=[0];G.glGenFramebuffers(1,o);return {id:o[0]}} bindFramebuffer(t,f){G.glBindFramebuffer(t,f?f.id:this.main)} framebufferTexture2D(a,b,c,t,l){G.glFramebufferTexture2D(a,b,c,t?t.id:0,l)} checkFramebufferStatus(t){return G.glCheckFramebufferStatus(t)} deleteFramebuffer(f){f&&G.glDeleteFramebuffers(1,new Uint32Array([f.id]))}
  drawBuffers(a){G.glDrawBuffers(a.length,new Uint32Array(a))} invalidateFramebuffer(){} readBuffer(b){G.glReadBuffer(b)}
  createVertexArray(){const o=[0];G.glGenVertexArrays(1,o);return {id:o[0]}} bindVertexArray(v){G.glBindVertexArray(v?v.id:0)}
  viewport(...a){G.glViewport(...a)} scissor(...a){G.glScissor(...a)} enable(x){G.glEnable(x)} disable(x){G.glDisable(x)} clearColor(...a){G.glClearColor(...a)} clear(m){G.glClear(m)} clearBufferuiv(a,b,v){G.glClearBufferuiv(a,b,Uint32Array.from(v))} blendFunc(a,b){G.glBlendFunc(a,b)} colorMask(...a){G.glColorMask(...a)}
  drawArrays(m,f,n){this.calls.draw++;G.glDrawArrays(m,f,n)} finish(){G.glFinish()} flush(){G.glFlush()}
  readPixels(x,y,w,h,f,t,b){G.glReadPixels(x,y,w,h,f,t,b)}
  getContextAttributes(){return {}}
}
