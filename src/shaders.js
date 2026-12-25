/* ---------- 着色器 ---------- */
const VS = `#version 300 es
void main(){vec2 p=vec2(gl_VertexID==1?3.:-1.,gl_VertexID==2?3.:-1.);gl_Position=vec4(p,0.,1.);}`;

/* 最后一步的顶点着色器顺便量一下整幅画面的平均亮度，用来自动曝光 */
const VS_EXPOSE = `#version 300 es
precision highp float;uniform sampler2D uTiny;out float vE;
void main(){vec2 p=vec2(gl_VertexID==1?3.:-1.,gl_VertexID==2?3.:-1.);gl_Position=vec4(p,0.,1.);
  ivec2 n=textureSize(uTiny,0);float l=0.;for(int y=0;y<n.y;y++)for(int x=0;x<n.x;x++)l+=dot(HDR_IN(texelFetch(uTiny,ivec2(x,y),0).rgb),vec3(.3,.5,.2));
  l/=float(n.x*n.y);vE=pow((1.+l/.2)/1.9,-.8);}`;

/* 镜头与光子守恒量：追踪和上色两步共用 */
const CAMERA = `
uniform float uA;            // 自旋
uniform vec4 uPos;           // r, sinθ, cosθ, ρ
uniform vec4 uGeo;           // √(r²+a²), α=√(2r)/ρ, 停止追踪的 u, 盘内缘 r
uniform mat4 uTet;           // 镜头坐标 → 自由落体标架
uniform vec4 uView;          // 半视场 (x,y)，偏移 (x,y)
vec3 lookDir(vec2 uv){return normalize(vec3((uv*2.-1.)*uView.xy+uView.zw,1.));}
struct Ray{float E,L,l,dr,dth;};
Ray launch(vec3 d){          // d：眼睛看过去的方向（右、上、前）；光子沿 −d 飞来
  vec4 k=uTet*vec4(1.,-d);float a=uA,s=uPos.y;Ray q;
  q.E=k.x-uGeo.y*k.y;q.l=uGeo.x*k.w-uGeo.y*a*s*k.y;q.L=q.l*s;
  q.dr=uPos.w*(uGeo.x*(k.y-uGeo.y*k.x)+uGeo.y*a*s*k.w);q.dth=uPos.w*k.z;return q;}
`;

/* 盘的发光：温度曲线来自 Page–Thorne 薄盘公式（查表），观测温度 = g·T，亮度 ∝ (gT)^4 */
const DISK = `
uniform sampler2D tCurve,tBody;  // 温度曲线；黑体颜色
uniform vec4 uDisk;              // 外缘 r, 峰值温度/K, 曝光, 频移开关
uniform float uSeen;             // 盘的可见程度
float keplerG(float r,float E,float L){float q=r*sqrt(r);return sqrt(max(r*r*r-3.*r*r+2.*uA*q,1e-4))/max((q+uA)*E-L,1e-3);}
vec3 bodyColor(float T){return texture(tBody,vec2(clamp((log2(T)-9.5)/6.5,0.,1.),.5)).rgb;}
float curveT(float r){return texture(tCurve,vec2((1./r-1./uDisk.x)/(1./uGeo.w-1./uDisk.x),.5)).r;}
float edgeMask(float r){return smoothstep(uDisk.x,uDisk.x*.62,r);}
vec3 glow(float r,float g){float t=curveT(r);g=mix(1.,g,uDisk.w);float x=t*g;return bodyColor(x*uDisk.y)*x*x*x*x*uDisk.z;}
`;

/* 第一步：逐像素追光。输出打包进两张 RGBA32UI，任何 WebGL2 设备都能写 */
const TRACE = `#version 300 es
precision highp float;precision highp int;precision highp sampler2D;
layout(location=0) out uvec4 o0;layout(location=1) out uvec4 o1;
uniform vec4 uRect;          // 目标尺寸 (x,y)，步长，临界处每像素光线数
uniform vec2 uHole;          // 黑洞中心在画面上的位置
uniform float uOff;          // 取样格错开半格：上色时每个像素由四条光线合成，边缘就不会起锯齿
${CAMERA}${DISK}
struct Hit{vec2 p;float t;};
struct Out{Hit a,b;vec3 ring;float ringA;vec3 dir;int n;int st;float near;};
float hm(float p,float dp,float q,float dq,float s,float h){float t=1.-s;return t*t*((1.+2.*s)*p+s*h*dp)+s*s*((3.-2.*s)*q-t*h*dq);}
vec3 hm3(vec3 p,vec3 dp,vec3 q,vec3 dq,float s,float h){float t=1.-s;return t*t*((1.+2.*s)*p+s*h*dp)+s*s*((3.-2.*s)*q-t*h*dq);}
float root(float p,float dp,float q,float dq,float h){           // 步内三次插值的零点
  float s=p/(p-q);for(int i=0;i<3;i++){float t=1.-s,z=hm(p,dp,q,dq,s,h);
    float d=6.*s*t*(q-p)+h*(dp*t*(1.-3.*s)-dq*s*(2.-3.*s));s-=z/(abs(d)<1e-7?1e-7:d);s=clamp(s,0.,1.);}return s;}
Out march(vec3 d,int maxN){
  Ray q=launch(d);float a=uA,a2=a*a,s=uPos.y,m=uPos.z;Out o;
  o.a.p=o.b.p=vec2(0);o.a.t=o.b.t=0.;o.ring=vec3(0);o.ringA=1.;o.dir=vec3(0,0,1);o.n=0;o.st=0;o.near=1.;
  float K=q.dth*q.dth+(a*q.E*s-q.l)*(a*q.E*s-q.l),iN=inversesqrt(K+8.*q.E*q.E);
  float E=q.E*iN,L=q.L*iN;K*=iN*iN;float J2=K+2.*a*E*L-a2*E*E,c=a*(a*E-L),e2=a2*E*E,cap=uGeo.z;
  float u=1./uPos.x,v=q.dr*iN*u*u;vec3 n=vec3(s,0.,m),w=vec3(-q.dth*m,-q.l,q.dth*s)*iN;
  float X=0.,D=0.,W0=0.;
  #define FU(u) (2.*c*(u)*(E+c*(u)*(u))-K*(u)*(1.-3.*(u)+2.*a2*(u)*(u)))
  #define FN(n) (-(J2+2.*e2*(n).z*(n).z)*(n)+vec3(0.,0.,e2*(n).z))
  #define FW(u,v) ((v)>0.?(E+c*(u)*(u)+(v))/max(1.-2.*(u)+a2*(u)*(u),1e-4):K*(u)*(u)/max(E+c*(u)*(u)-(v),1e-5))
  W0=FW(u,v);
  {float rp=1.+sqrt(1.-a2);if(uPos.x<rp&&2.*rp*E-a*L<=0.){o.st=2;return o;}}   // 视界内：这些光不是从我们这边的外部宇宙来的
  for(int i=0;i<maxN;i++){
    if(u>cap&&v>0.){o.st=2;break;}
    float h=uRect.z,h2=h*h,hh=.5*h;
    float a1=FU(u),ua=u+hh*v+.125*h2*a1,A2=FU(ua),ub=u+h*v+.5*h2*A2,A3=FU(ub);
    float u1=u+h*v+h2*(a1+2.*A2)/6.,v1=v+h*(a1+4.*A2+A3)/6.;
    vec3 b1=FN(n),na=n+hh*w+.125*h2*b1,b2=FN(na),nb=n+h*w+.5*h2*b2,b3=FN(nb);
    vec3 n1=n+h*w+h2*(b1+2.*b2)/6.,w1=w+h*(b1+4.*b2+b3)/6.;
    float um=.5*(u+u1)+.125*h*(v-v1),vm=1.5*(u1-u)/h-.25*(v+v1),W1=FW(u1,v1),Wm=FW(um,vm);
    float dX0=-a*(W0-E),dX1=-a*(W1-E),X1=X-a*h*((W0+4.*Wm+W1)/6.-E);
    float c0=max(u,2e-3),cm=max(um,2e-3),c1=max(u1,2e-3),zm=.5*(n.z+n1.z);
    if(n.z*n1.z<0.){
      float r=root(n.z,w.z,n1.z,w1.z,h),uh=hm(u,v,u1,v1,r,h),Xh=hm(X,dX0,X1,dX1,r,h);vec2 p=normalize(hm3(n,w,n1,w1,r,h).xy);
      float C=cos(Xh),S=sin(Xh);p=vec2(p.x*C-p.y*S,p.x*S+p.y*C)*max(uh,1e-4);
      float uc=max(uh,2e-3),t=D+r*h*(E/(c0*uc)+(W0/c0+mix(W0/c0,W1/c1,r))+a2*E*n.z*n.z/3.);
      o.n++;
      if(o.n==1){o.a.p=p;o.a.t=t;}
      else if(o.n==2){o.b.p=p;o.b.t=t;}
      else if(uh>1./uDisk.x&&uh<1./uGeo.w){float R=1./uh,al=.9*edgeMask(R)*uSeen;o.ring+=o.ringA*al*glow(R,keplerG(R,q.E,q.L));o.ringA*=1.-al;}
    }
    if(u>0.&&u1<=0.){float r=root(u,v,u1,v1,h),Xh=hm(X,dX0,X1,dX1,r,h),C=cos(Xh),S=sin(Xh);vec3 p=normalize(hm3(n,w,n1,w1,r,h));
      o.dir=vec3(p.x*C-p.y*S,p.x*S+p.y*C,p.z);o.st=1;}
    D+=h*(E/(c0*c1)+(W0/c0+4.*Wm/cm+W1/c1)/3.+a2*E*zm*zm);
    u=u1;v=v1;n=n1;w=w1;X=X1;W0=W1;if(u>.22)o.near=min(o.near,v*v+a1*a1);
    if(u<0.&&(u<-.05||v>-.6*E))break;
  }
  return o;}
uvec2 packDir(vec3 d){d/=abs(d.x)+abs(d.y)+abs(d.z);vec2 p=d.z>=0.?d.xy:(1.-abs(d.yx))*vec2(d.x<0.?-1.:1.,d.y<0.?-1.:1.);return uvec2(clamp(p*.5+.5,0.,1.)*4194303.+.5);}
uint packE(vec3 c){float m=max(max(c.r,c.g),max(c.b,1e-6)),e=ceil(log2(m)),k=exp2(-e)*255.;uvec3 q=uvec3(clamp(c*k,0.,255.));return q.r|(q.g<<8)|(q.b<<16)|(uint(clamp(e+128.,0.,255.))<<24);}
void main(){
  vec2 px=gl_FragCoord.xy+uOff,at=px,rad=px-uHole*uRect.xy;rad/=max(length(rad),1e-3);
  Out o;float cover=0.,ringA=1.,crit=.014*uPos.x*2.*uView.x/uRect.x,k=1./uRect.w;vec3 ring=vec3(0);bool ed=false,sky=false;int g=int(uRect.w);
  for(int i=0;i<=g;i++){                                          // 第 0 条走像素中心；只有紧贴临界曲线的像素才多打几条取平均，因为光子环比像素还细
    Out e=march(lookDir(at/uRect.xy),MAXN);
    if(i==0){o=e;sky=e.st==1;cover=sky?1.:0.;ringA=e.ringA;ring=e.ring;ed=e.near<crit;if(g<2||!ed)break;cover=ringA=0.;ring=vec3(0);}
    else{ring+=e.ring*k;ringA+=e.ringA*k;if(e.st==1){cover+=k;if(!sky){sky=true;o.dir=e.dir;o.st=1;}}}
    at=px+rad*((float(i)+.5)*k-.5);
  }
  uvec2 e=min(packDir(o.dir),uvec2(4194303u));                    // 方向各 22 位，其余位放标记
  e.x|=(uint(cover*255.+.5)<<22)|(uint(min(o.n,3))<<30);e.y|=(uint(ringA*255.+.5)<<22)|(o.st==1?1u<<30:0u)|(ed?1u<<31:0u);
  o0=uvec4(e,floatBitsToUint(o.a.p));
  o1=uvec4(packHalf2x16(vec2(o.a.t,o.b.t)),packE(ring),floatBitsToUint(o.b.p));
}`;

/* 可无缝平铺的噪声，只在启动时画一次，给盘面气流当纹理（艺术加工，不是流体模拟） */
const NOISE = `#version 300 es
precision highp float;out vec4 o;uniform vec2 uSize;
float h2(vec2 p){vec3 q=fract(vec3(p.xyx)*vec3(.1031,.1030,.0973));q+=dot(q,q.yzx+33.33);return fract((q.x+q.y)*q.z);}
vec2 gr(vec2 i,float p,float s){i=mod(i,p)+s*17.3;float a=6.2832*h2(i);return vec2(cos(a),sin(a));}
float gn(vec2 x,float p,float s){vec2 i=floor(x),f=x-i,u=f*f*f*(f*(f*6.-15.)+10.);
  return mix(mix(dot(gr(i,p,s),f),dot(gr(i+vec2(1,0),p,s),f-vec2(1,0)),u.x),mix(dot(gr(i+vec2(0,1),p,s),f-vec2(0,1)),dot(gr(i+vec2(1,1),p,s),f-vec2(1,1)),u.x),u.y);}
void main(){vec2 x=gl_FragCoord.xy/uSize;float a=0.,b=0.,c=0.,d=0.,w=.5;
  for(int i=0;i<6;i++){float p=float(4<<i),s=float(i);a+=w*gn(x*p,p,s);b+=w*(1.-abs(2.2*gn(x*p,p,s+7.)));c+=w*gn(x*p*2.,p*2.,s+13.);d+=w*gn(x*p,p,s+23.);w*=.55;}
  o=vec4(.5+a*.85,clamp(b*.95-.1,0.,1.),.5+c*.85,.5+d*.85);}`;

/* 远处的银河：立方体贴图，也只画一次 */
const SKY = `#version 300 es
precision highp float;out vec4 o;uniform mat3 uFace;uniform vec2 uSize;
float h3(vec3 p){p=fract(p*.1031);p+=dot(p,p.zyx+31.32);return fract((p.x+p.y)*p.z);}
float vn(vec3 x){vec3 i=floor(x),f=x-i;f=f*f*(3.-2.*f);
  return mix(mix(mix(h3(i),h3(i+vec3(1,0,0)),f.x),mix(h3(i+vec3(0,1,0)),h3(i+vec3(1,1,0)),f.x),f.y),mix(mix(h3(i+vec3(0,0,1)),h3(i+vec3(1,0,1)),f.x),mix(h3(i+vec3(0,1,1)),h3(i+vec3(1,1,1)),f.x),f.y),f.z);}
float fb(vec3 p){float s=0.,w=.5;for(int i=0;i<6;i++){s+=w*vn(p);p=p*2.03+7.1;w*=.52;}return s;}
void main(){vec3 d=normalize(uFace*vec3(gl_FragCoord.xy/uSize*2.-1.,1.));
  vec3 ax=normalize(vec3(.42,-.30,.86)),core=normalize(vec3(-.76,.42,.52));core=normalize(core-ax*dot(core,ax));
  float b=dot(d,ax),c=dot(d,core);b+=.12*(fb(d*2.1+3.)-.5)+.05*(fb(d*6.+9.)-.5);
  float w=mix(.09,.19,smoothstep(-.3,1.,c)),band=exp(-b*b/(w*w)),bulge=exp(-(b*b*14.+(1.-c)*4.2));
  float cl=fb(d*4.+11.),fi=fb(d*15.+5.),fj=fb(d*vec3(9.)+cl*2.+31.);
  float dust=smoothstep(.44,.60,fj)*exp(-b*b/(.30*w*w))+.7*smoothstep(.50,.66,fb(d*7.+60.))*band;
  float g=band*pow(cl*1.7,2.2)*(.25+.75*smoothstep(-1.,.9,c))+bulge*1.25;g*=.35+1.25*fi*fi*2.;
  vec3 col=mix(vec3(.30,.44,.95),vec3(1.,.70,.42),clamp(bulge*1.5+.22*c+.18,0.,1.))*g;
  col*=mix(vec3(1),vec3(.10,.05,.035),clamp(dust,0.,.93));
  col+=vec3(.95,.12,.26)*.55*band*pow(smoothstep(.56,.80,fb(d*8.+40.)),2.)*(1.-.5*dust);
  col+=vec3(.10,.16,.42)*.22*pow(smoothstep(.35,.9,fb(d*2.6+70.)),2.);
  col=col*.62+vec3(.0008,.0012,.0024);
  o=vec4(sqrt(clamp(col*.7,0.,1.)),1.);}`;

/* 第二步：读取光线落点，给盘、星空和光斑上色。频移每帧按像素现算 */
const SHADE = `#version 300 es
precision highp float;precision highp int;precision highp sampler2D;precision highp usampler2D;
out vec4 o;
uniform usampler2D g0,g1;uniform sampler2D tNoise;uniform samplerCube tSky;
uniform vec4 uRect;          // 输出尺寸 (x,y)，追踪图尺寸 (x,y)
uniform vec4 uNow;           // 镜头方位角, 时刻, 星空亮度, 单像素立体角
uniform vec4 uSpot[4];       // r, 初始方位角, 点亮时刻, 强度
uniform float uGrid,uOff;
${CAMERA}${DISK}
struct Px{vec3 d;vec2 a,b;float ua,ub,ta,tb,cover,ringA;vec3 ring;float n,sky,ed;};
vec3 unDir(uvec2 u){vec2 p=vec2(u&4194303u)/4194303.*2.-1.;vec3 d=vec3(p,1.-abs(p.x)-abs(p.y));if(d.z<0.)d.xy=(1.-abs(d.yx))*vec2(d.x<0.?-1.:1.,d.y<0.?-1.:1.);return normalize(d);}
vec3 unE(uint u){return vec3(u&255u,(u>>8)&255u,(u>>16)&255u)/255.*exp2(float(u>>24)-128.);}
Px get(ivec2 p){p=clamp(p,ivec2(0),ivec2(uRect.zw)-(uOff<0.?0:1));uvec4 x=texelFetch(g0,p,0),y=texelFetch(g1,p,0);Px q;
  q.d=unDir(x.xy);q.n=float(x.x>>30);q.sky=float((x.y>>30)&1u);q.ed=float(x.y>>31);q.cover=float((x.x>>22)&255u)/255.;q.ringA=float((x.y>>22)&255u)/255.;
  q.a=uintBitsToFloat(x.zw);vec2 t=unpackHalf2x16(y.x);q.ta=t.x;q.tb=t.y;q.ring=unE(y.y);q.b=uintBitsToFloat(y.zw);q.ua=length(q.a);q.ub=length(q.b);return q;}
float hash(vec2 p){vec3 q=fract(vec3(p.xyx)*vec3(.1031,.1030,.0973));q+=dot(q,q.yzx+33.33);return fract((q.x+q.y)*q.z);}
vec2 turn(vec2 p,float c,float s){return vec2(p.x*c-p.y*s,p.x*s+p.y*c);}
/* 盘面花纹：随开普勒转动被剪切拉长，两套相位交替淡入淡出，避免越卷越紧 */
vec2 streaks(float r,float ph,float t,float lod){
  float om=1./(r*sqrt(r)+uA),T=84.,x=log(r),res=0.,hot=0.;
  for(int i=0;i<2;i++){float q=t/T+.5*float(i),k=floor(q),f=q-k,w=1.-abs(2.*f-1.),z=(f-.5)*T;
    float a=(ph-om*z)/6.28318+.37*x,j=hash(vec2(k,float(i)+3.));
    vec4 n=textureLod(tNoise,vec2(a*1.+j,x*1.7+j*5.),lod-1.),m=textureLod(tNoise,vec2(a*3.-j,x*4.1+j),lod+.6);
    float v=.55*n.r+.30*m.g+.28*m.b;res+=w*v;hot+=w*n.a;}
  return vec2(res,hot);}
vec4 disk(vec2 p,float dt,vec2 jx,vec2 jy,float du,float E,float L){      // p = (cosφ, sinφ)/r
  float u=length(p);vec2 e=p/max(u,1e-5);
  float ui=1./uGeo.w,uo=1./uDisk.x;if(u+.5*du<uo||u-.5*du>ui)return vec4(0);
  float dp=length(vec2(dot(jx,vec2(-e.y,e.x)),dot(jy,vec2(-e.y,e.x))))/max(u,1e-4);
  int N=du>.06*(ui-uo)?6:1;vec4 s=vec4(0);float ph=atan(p.y,p.x);
  for(int i=0;i<N;i++){
    float uu=u+du*((float(i)+.5)/float(N)-.5);if(uu<uo||uu>ui)continue;
    float r=1./uu,g=keplerG(r,E,L);
    float lod=log2(512.*max(max(dp/6.283,du/uu/float(N)*1.7),1e-5))-.6;
    vec2 k=streaks(r,ph,uNow.y-dt,clamp(lod,0.,8.));float v=clamp((k.x-.34)*2.1,0.,1.6);
    float inner=smoothstep(ui,ui*.93,uu),em=edgeMask(r);
    float dense=smoothstep(.09,.20,uu/ui);float al=clamp(mix(.30+1.2*v,.90+.3*v,dense)*em,0.,1.)*inner;
    vec3 c=glow(r,g)*(.22+1.35*v*v+.25*k.y);
    s+=vec4(c*al,al)/float(N);}
  return s;}
vec3 spots(vec2 p,float dt,vec2 jx,vec2 jy,float E,float L){
  float u=length(p);if(u<.02)return vec3(0);float r=1./u,ph=atan(p.y,p.x),px=length(vec2(length(jx),length(jy)))*r*r;vec3 c=vec3(0);
  for(int i=0;i<4;i++){vec4 s=uSpot[i];if(s.w<=0.)continue;float te=uNow.y-dt-s.z;if(te<0.)continue;
    float om=1./(s.x*sqrt(s.x)+uA),d=mod(ph-s.y-om*te+3.14159,6.28318)-3.14159;
    float sg=.36+.03*s.x+.35*px,rr=(r-s.x)/sg,ar=d*s.x/sg,tail=d<0.?exp(d*3.2)*exp(-rr*rr*2.)*.10:0.;
    float g=mix(1.,keplerG(s.x,E,L),uDisk.w);c+=s.w*(exp(-.5*(rr*rr+ar*ar))*1.0+tail)*g*g*g*g*vec3(.05,1.,.55)*smoothstep(0.,3.,te);}
  return c;}
const mat3 TW=mat3(.36,.48,-.8,-.8,.60,0.,.48,.64,.60);
vec3 starLayer(vec3 d,vec3 jx,vec3 jy,float N,float keep,float amp,float om,float g){
  vec3 a=abs(d);float f=a.x>a.y&&a.x>a.z?0.:a.y>a.z?1.:2.;vec3 q=f<.5?d.yzx:f<1.5?d.zxy:d;float sg=q.z<0.?-1.:1.;
  vec2 uv=atan(q.xy/abs(q.z))*1.27324;vec2 c=floor((uv*.5+.5)*N);vec2 bc=fract((uv*.5+.5)*N);bc=smoothstep(0.,.09,min(bc,1.-bc));float win=bc.x*bc.y,id=f*2.+(sg<0.?1.:0.);vec2 sd=c+id*vec2(131.,71.);
  float h=hash(sd);if(h>keep)return vec3(0);vec2 j=vec2(hash(sd+19.7),hash(sd+47.3))*.74+.13;
  vec2 su=tan(((c+j)/N*2.-1.)/1.27324);vec3 s=normalize(vec3(su,1.));s.z*=sg;s=f<.5?s.zxy:f<1.5?s.yzx:s;
  vec3 e=s-d;float re=om*.07,A=dot(jx,jx)+re,B=dot(jx,jy),C=dot(jy,jy)+re,D=max(A*C-B*B,1e-16),x=dot(e,jx),y=dot(e,jy);vec2 p=vec2(C*x-B*y,A*y-B*x)/D;
  float det=sqrt(D),mu=min(om/det,9.),m=hash(sd+83.1),fl=amp*pow(m,7.)*3.+amp*.12*m;
  float cell=2.4/(N*N);fl*=smoothstep(.5,.06,det/cell);
  float T=(hash(sd+61.)<.2?3600.:mix(4800.,16000.,pow(hash(sd+5.5),1.6)))*g;
  float r2=dot(p,p);return bodyColor(T)*fl*mu*win*(exp(-r2*1.15)+.018/(1.+r2*.6)*smoothstep(90.,0.,r2));}
void main(){
  vec2 uv=gl_FragCoord.xy/uRect.xy,q=uv*uRect.zw-.5-uOff;ivec2 i=ivec2(floor(q));vec2 f=q-vec2(i);
  Px P[4];P[0]=get(i);P[1]=get(i+ivec2(1,0));P[2]=get(i+ivec2(0,1));P[3]=get(i+ivec2(1,1));
  vec4 W=vec4((1.-f.x)*(1.-f.y),f.x*(1.-f.y),(1.-f.x)*f.y,f.x*f.y)+1e-4;vec2 sc=uRect.zw/uRect.xy;
  vec3 look=lookDir(uv);Ray ry=launch(look);
  float ed=dot(W,vec4(P[0].ed,P[1].ed,P[2].ed,P[3].ed))/dot(W,vec4(1));float cover=0.,ringA=0.,wa=0.,wb=0.,ws=0.,ta=0.,tb=0.,ua=0.,ub=0.;vec3 d=vec3(0),ring=vec3(0);vec2 a=vec2(0),b=vec2(0);
  for(int k=0;k<4;k++){float w=W[k],x=w*step(.5,P[k].n),y=w*step(1.5,P[k].n),z=w*P[k].sky;
    cover+=w*P[k].cover;ringA+=w*P[k].ringA;ring+=w*P[k].ring;a+=x*P[k].a;ua+=x*P[k].ua;ta+=x*P[k].ta;wa+=x;b+=y*P[k].b;ub+=y*P[k].ub;tb+=y*P[k].tb;wb+=y;d+=z*P[k].d;ws+=z;}
  float tot=W.x+W.y+W.z+W.w,ca=cos(uNow.x),sa=sin(uNow.x);vec4 acc=vec4(0,0,0,1);
  #define GRAD(m,c,X,Y,T) T X=T(0),Y=T(0);{float s0=step(c,P[0].m)*step(c,P[1].m),s1=step(c,P[2].m)*step(c,P[3].m),s2=step(c,P[0].m)*step(c,P[2].m),s3=step(c,P[1].m)*step(c,P[3].m);
  #define GEND(v,X,Y) X=(s0*(P[1].v-P[0].v)+s1*(P[3].v-P[2].v))/max(s0+s1,1.)*sc.x;Y=(s2*(P[2].v-P[0].v)+s3*(P[3].v-P[1].v))/max(s2+s3,1.)*sc.y;}
  if(wa>0.&&uSeen>0.){a*=ua/wa/max(length(a),1e-6);ta/=wa;GRAD(n,.5,jx,jy,vec2) GEND(a,jx,jy) GRAD(n,.5,ux,uy,float) GEND(ua,ux,uy)
    vec2 p=turn(a,ca,sa);jx=turn(jx,ca,sa);jy=turn(jy,ca,sa);
    vec4 c=disk(p,ta,jx,jy,length(vec2(ux,uy)),ry.E,ry.L)*uSeen;c.rgb+=spots(p,ta,jx,jy,ry.E,ry.L);{float k=wa/tot;c*=k*k*(3.-2.*k);}acc.rgb+=c.rgb;acc.a*=1.-c.a;}
  if(wb>0.&&uSeen>0.){b*=ub/wb/max(length(b),1e-6);tb/=wb;GRAD(n,1.5,jx,jy,vec2) GEND(b,jx,jy) GRAD(n,1.5,ux,uy,float) GEND(ub,ux,uy)
    vec2 p=turn(b,ca,sa);jx=turn(jx,ca,sa);jy=turn(jy,ca,sa);
    vec4 c=disk(p,tb,jx,jy,length(vec2(ux,uy)),ry.E,ry.L)*uSeen;c.rgb+=spots(p,tb,jx,jy,ry.E,ry.L);{float k=wb/tot;c*=k*k*(3.-2.*k);}acc.rgb+=acc.a*c.rgb;acc.a*=1.-c.a;}
  ring/=tot;ring/=1.+.6*max(ring.r,max(ring.g,ring.b));acc.rgb+=acc.a*ring;acc.a*=ringA/tot;
  if(ws>0.&&acc.a>.004){d=normalize(d);GRAD(sky,.5,dx,dy,vec3) GEND(d,dx,dy)
    d.xy=turn(d.xy,ca,sa);dx.xy=turn(dx.xy,ca,sa);dy.xy=turn(dy.xy,ca,sa);
    float g=clamp(1./max(ry.E,1e-3),.05,8.);g=mix(1.,g,uDisk.w);
    float dl=length(dx)+length(dy);vec3 s=textureLod(tSky,d,clamp(log2(dl*150.),0.,7.)).rgb;if(ed>0.)s=mix(s,(textureLod(tSky,vec3(1,0,0),8.).rgb+textureLod(tSky,vec3(-1,0,0),8.).rgb+textureLod(tSky,vec3(0,1,0),8.).rgb+textureLod(tSky,vec3(0,-1,0),8.).rgb)*.25,ed);s*=s;s*=bodyColor(6500.*g)*min(g*g*g*g,30.)*.5;
    if(ed<.99&&dot(dx,dx)>0.&&dot(dy,dy)>0.){float gg=min(g*g*g*g,30.);s+=(starLayer(d,dx,dy,34.,.62,3.6,uNow.w,g)+starLayer(TW*d,TW*dx,TW*dy,96.,.55,.85,uNow.w,g))*gg*(1.-ed);}
    if(uGrid>0.){float la=asin(clamp(d.z,-1.,1.)),lo=atan(d.y,d.x);vec2 c=vec2(lo,la)*57.29578/15.,e=abs(fract(c-.5)-.5)*15./57.3;e.x*=cos(la);
      float px=sqrt(max(length(cross(dx,dy)),1e-12)),l=smoothstep(1.6,.4,min(e.x,e.y)/max(length(dx)+length(dy),1e-6)*1.6);s=mix(s,vec3(.16,.5,.62)*(la>0.?vec3(1):vec3(1.7,.55,.35)),uGrid*l*.8);}
    acc.rgb+=acc.a*cover/tot*s*uNow.z;}
  o=vec4(HDR_OUT(min(acc.rgb,vec3(HDR_MAX))),1.);}`;

/* 光晕：逐级缩小再放大（艺术加工，模仿镜头眩光） */
const DOWN = `#version 300 es
precision highp float;out vec4 o;uniform sampler2D t;uniform vec2 uPx,uSize;uniform float uFirst;
vec3 S(vec2 p){return HDR_IN(texture(t,p).rgb);}
void main(){vec2 p=gl_FragCoord.xy/uSize,h=uPx;vec3 c=S(p)*4.+S(p+h*vec2(1,1))+S(p+h*vec2(-1,1))+S(p+h*vec2(1,-1))+S(p-h);c/=8.;
  if(uFirst>.5){c/=1.+max(c.r,max(c.g,c.b))*.05;}o=vec4(HDR_OUT(c),1.);}`;
const UP = `#version 300 es
precision highp float;out vec4 o;uniform sampler2D t,b;uniform vec2 uPx,uSize;uniform float uMix;
vec3 S(vec2 p){return HDR_IN(texture(t,p).rgb);}
void main(){vec2 p=gl_FragCoord.xy/uSize,h=uPx;vec3 c=S(p+vec2(-2.*h.x,0))+S(p+vec2(2.*h.x,0))+S(p+vec2(0,2.*h.y))+S(p-vec2(0,2.*h.y))+2.*(S(p+h)+S(p-h)+S(p+vec2(h.x,-h.y))+S(p+vec2(-h.x,h.y)));
  o=vec4(HDR_OUT(HDR_IN(texture(b,p).rgb)+c/12.*uMix),1.);}`;
/* 望远镜的模糊：可分离高斯 */
const BLUR = `#version 300 es
precision highp float;out vec4 o;uniform sampler2D t;uniform vec2 uDir,uSize;uniform float uSig;
void main(){vec2 p=gl_FragCoord.xy/uSize;vec3 c=vec3(0);float w=0.;for(int i=-30;i<=30;i++){float x=float(i)/30.*3.*uSig,k=exp(-.5*x*x/(uSig*uSig));c+=k*HDR_IN(texture(t,p+uDir*x).rgb);w+=k;}o=vec4(HDR_OUT(c/w),1.);}`;

const FINAL = `#version 300 es
precision highp float;out vec4 o;in float vE;uniform sampler2D t,b,e;uniform vec2 uSize;uniform vec4 uFx; // 光晕, 曝光, 望远镜, 渐黑
uniform vec2 uSeed;
float hash(vec2 p){vec3 q=fract(vec3(p.xyx)*vec3(.1031,.1030,.0973));q+=dot(q,q.yzx+33.33);return fract((q.x+q.y)*q.z);}
vec3 aces(vec3 x){return clamp(x*(2.51*x+.03)/(x*(2.43*x+.59)+.14),0.,1.);}
vec3 tone(vec3 x){                                                // 压缩高光：一半逐通道、一半保色相
  float l=max(x.r,max(x.g,x.b));if(l<=0.)return x;vec3 a=aces(x*.62),b=x/l*aces(vec3(l*.62)).x;return mix(a,b,.35);}
void main(){vec2 p=gl_FragCoord.xy/uSize;vec3 c=HDR_IN(texture(t,p).rgb)+HDR_IN(texture(b,p).rgb)*uFx.x;c=tone(c*uFx.y*vE);
  if(uFx.z>0.){float l=dot(HDR_IN(texture(e,p).rgb),vec3(.3,.5,.2))*uFx.y;l=1.-exp(-l*1.5);vec3 h=clamp(vec3(l*2.3,l*2.3-.72,l*2.6-1.75),0.,1.);c=mix(c,h*h*.96,uFx.z);}
  c=pow(max(c,0.),vec3(1./2.2));c+=(hash(gl_FragCoord.xy+uSeed)-.5)/255.;o=vec4(c*uFx.w,1.);}`;
