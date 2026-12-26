/**
 * ฉากหลังของ XO 3D วาดด้วยคณิตศาสตร์ล้วน ไม่ใช้ภาพ
 * 1 หลุมดำ, 2 ใต้ทะเล, 3 ทะเลลาวา, 4 คืนลอยกระทง
 */
export const SCENIC_SKY = `#version 300 es
precision highp float; in vec2 vUv; out vec4 o;
uniform vec3 uF,uR,uU,uEye,uTop,uLow; uniform float uTime; uniform int uKind;
float h(vec2 p){ p=fract(p*vec2(123.34,456.21)); p+=dot(p,p+45.32); return fract(p.x*p.y); }
float h3(vec3 p){ p=fract(p*vec3(.1031,.1030,.0973)); p+=dot(p,p.yzx+33.33); return fract((p.x+p.y)*p.z); }
float n(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f); return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x),f.y); }
float n3(vec3 p){ vec3 i=floor(p),f=fract(p); f=f*f*(3.-2.*f); vec2 e=vec2(0,1);
  return mix(mix(mix(h3(i),h3(i+e.yxx),f.x),mix(h3(i+e.xyx),h3(i+e.yyx),f.x),f.y),mix(mix(h3(i+e.xxy),h3(i+e.yxy),f.x),mix(h3(i+e.xyy),h3(i+e.yyy),f.x),f.y),f.z); }
float fbm(vec2 p){ return n(p)*.5+n(p*2.03+3.1)*.27+n(p*4.1+7.7)*.15+n(p*8.3)*.08; }
float fbm3(vec3 p){ return n3(p)*.55+n3(p*2.1+5.)*.28+n3(p*4.3)*.17; }
float stars(vec3 d,float s){ vec3 p=d*s,i=floor(p); float r=h3(i); vec3 c=vec3(h3(i+7.),h3(i+13.),h3(i+29.))*.6+.2; return step(.93,r)*smoothstep(.16,.0,length(fract(p)-c))*(.55+.45*sin(uTime*(1.+r*3.)+r*90.)); }
vec3 space(vec3 d){
  float a=fbm3(d*2.2+vec3(0,uTime*.008,0)), b=fbm3(d*3.4+9.);
  vec3 c=mix(vec3(.006,.004,.03),vec3(.1,.02,.24),smoothstep(.42,.85,a)); c+=vec3(.0,.09,.24)*smoothstep(.52,.9,b); c+=vec3(.32,.05,.24)*smoothstep(.66,1.05,a*b*2.);
  c+=stars(d,38.)*vec3(1.,.95,.85)+stars(d,75.)*vec3(.6,.75,1.)*.7;
  vec3 B=normalize(vec3(-.5,-.04,-.86)),X=normalize(cross(B,vec3(.18,1.,0.))),Y=cross(X,B); float w=dot(d,B);
  if(w>.05){ vec2 q=vec2(dot(d,X),dot(d,Y))/w; float r=length(q); float R=.15;
    float ring=exp(-abs(r-R*1.13)*46.)*1.7+exp(-abs(r-R*1.45)*13.)*.5;
    c*=smoothstep(R*.98,R*1.9,r); c+=vec3(1.,.5,.16)*ring;
    vec2 e=vec2(q.x,q.y*5.2); float k=length(e), an=atan(e.y,e.x); float st=n(vec2(an*3.+k*9.-uTime*1.3,k*26.))*.6+n(vec2(an*7.-uTime*2.+k*14.,k*60.))*.4;
    float disc=smoothstep(R*1.5,R*1.9,k)*smoothstep(R*4.6,R*2.2,k); float front=q.y<0.?1.:smoothstep(R*.94,R*1.02,r);
    float dop=1.+.65*clamp(-q.x/.5,-1.,1.); c=mix(c,vec3(0),disc*front*.35); c+=mix(vec3(1.,.24,.04),vec3(1.,.86,.55),smoothstep(R*3.4,R*1.6,k))*disc*front*(.35+st*1.5)*dop; }
  return c; }
vec3 sea(vec3 d){
  float y=d.y; vec3 c=mix(vec3(.0,.09,.2),vec3(.02,.38,.55),smoothstep(-.35,.55,y)); c=mix(c,vec3(.45,.95,.95),smoothstep(.45,1.,y)*.7);
  float a=atan(d.x,-d.z); float ray=n(vec2(a*7.+uTime*.12,uTime*.1))*n(vec2(a*15.-uTime*.18,3.)); c+=vec3(.25,.75,.75)*ray*smoothstep(-.3,.6,y)*.75;
  if(y<-.01){ vec2 p=uEye.xz+d.xz*(uEye.y+5.)/-y; float t=length(p-uEye.xz); vec2 w=p*.55; float k=0.; for(int i=0;i<3;i++){ w+=vec2(sin(w.y*1.3+uTime*.7),cos(w.x*1.4-uTime*.6))*.6; k+=1./(1.+22.*abs(sin(w.x)*cos(w.y))); }
    float du=n(p*vec2(.5,2.2)+n(p*.4)*3.); vec3 s=mix(vec3(.05,.28,.33),vec3(.28,.55,.48),du*.7)+vec3(.35,.8,.7)*k*.22; c=mix(s,c,smoothstep(9.,42.,t)); }
  return c; }
vec3 lava(vec3 d){
  float f=fbm3(d*vec3(2.5,5.,2.5)+vec3(0,-uTime*.05,uTime*.03)); vec3 c=mix(vec3(.55,.1,.02),vec3(.035,.01,.03),smoothstep(-.02,.42,d.y)); c=mix(c,vec3(.02,.008,.02),smoothstep(.45,.75,f)*.8); c+=vec3(.9,.25,.03)*smoothstep(.16,.0,abs(d.y))*.55;
  float a=atan(d.x,-d.z), m=.05+.13*n(vec2(a*3.,1.))+.05*n(vec2(a*11.,4.)); if(d.y<m) c=mix(vec3(.05,.012,.02),vec3(.5,.1,.02),smoothstep(m,0.,d.y)*.5);
  if(d.y<-.005){ vec2 p=uEye.xz+d.xz*(uEye.y+5.)/-d.y; float t=length(p-uEye.xz); vec2 q=p*.32; vec2 w=vec2(fbm(q+uTime*.03),fbm(q+vec2(5.2,1.3)-uTime*.025)); float v=fbm(q*1.3+w*2.6);
    float crack=smoothstep(.035,.0,abs(v-.5)); float hot=smoothstep(.62,.86,v); vec3 s=mix(vec3(.035,.012,.018),vec3(.14,.03,.02),n(p*2.)); s=mix(s,vec3(.95,.22,.02),crack); s=mix(s,vec3(1.,.55,.08),hot); s+=vec3(1.,.8,.3)*hot*hot*.5; s*=.85+.15*sin(uTime*1.4+v*9.); c=mix(s,c,smoothstep(14.,60.,t)); }
  return c; }
vec3 loySky(vec3 d){
  vec3 c=mix(vec3(.17,.09,.36),vec3(.012,.018,.1),smoothstep(-.02,.6,d.y)); c+=vec3(.55,.2,.3)*smoothstep(.22,.0,d.y)*.4; c+=(stars(d,44.)+stars(d,80.)*.6)*smoothstep(.02,.25,d.y);
  vec3 M=normalize(vec3(-.27,.095,-.95)); float g=acos(clamp(dot(d,M),-1.,1.)); float cr=fbm(d.xy*16.); c+=vec3(1.,.83,.55)*(exp(-g*7.)*.5); c=mix(c,vec3(1.,.93,.74)*(.78+.3*cr),smoothstep(.108,.103,g));
  float cl=fbm(vec2(d.x*3.+uTime*.01,d.y*11.)); c=mix(c,vec3(.32,.2,.45),smoothstep(.5,.75,cl)*.5*smoothstep(.0,.15,d.y));
  float a=atan(d.x,-d.z), m=.018+.055*n(vec2(a*3.2,7.))+.02*n(vec2(a*11.,2.)); if(d.y<m&&d.y>=-.001) c=mix(vec3(.02,.02,.07),vec3(.12,.08,.22),smoothstep(m,.0,d.y)); return c; }
vec3 loy(vec3 d){ if(d.y>-.001) return loySky(d);
  vec2 p=uEye.xz+d.xz*(uEye.y+5.)/-d.y; float t=length(p-uEye.xz); vec2 q=p*.9; float e=.12; float k=n(q+uTime*.35)+n(q*2.3-uTime*.5)*.5; float kx=n(q+vec2(e,0)+uTime*.35)+n((q+vec2(e,0))*2.3-uTime*.5)*.5, ky=n(q+vec2(0,e)+uTime*.35)+n((q+vec2(0,e))*2.3-uTime*.5)*.5;
  vec3 N=normalize(vec3((k-kx)*1.1,1.6,(k-ky)*1.1)); vec3 r=reflect(d,N); r.y=abs(r.y)+.01; r=normalize(r); float fr=.18+.82*pow(1.-max(dot(-d,N),0.),3.); vec3 c=mix(vec3(.01,.05,.13),loySky(r),fr); return mix(c,loySky(normalize(vec3(d.x,.004,d.z))),smoothstep(60.,190.,t)); }
void main(){ vec3 d=normalize(uF+uR*vUv.x+uU*vUv.y); vec3 c=uKind==1?space(d):uKind==2?sea(d):uKind==3?lava(d):loy(d);
  c=c/(1.+c*.22)*1.12; o=vec4(pow(clamp(c,0.,1.),vec3(1./2.2)),1.); }`;
