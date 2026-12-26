/**
 * ฉากหลังที่เคลื่อนไหวได้ วาดด้วยคณิตศาสตร์ล้วน ไม่ใช้ภาพ
 * แต่ละฉากคอมไพล์เฉพาะส่วนของตัวเอง เปิดเกมบนมือถือจะได้ไม่ต้องรอ
 */
const COMMON = `#version 300 es
precision highp float; in vec2 vUv; out vec4 o;
uniform vec3 uF,uR,uU,uEye,uTop,uLow,uMood,uSunAt; uniform float uTime;
float h(vec2 p){ p=fract(p*vec2(123.34,456.21)); p+=dot(p,p+45.32); return fract(p.x*p.y); }
float h3(vec3 p){ p=fract(p*vec3(.1031,.1030,.0973)); p+=dot(p,p.yzx+33.33); return fract((p.x+p.y)*p.z); }
float n(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f); return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x),f.y); }
float n3(vec3 p){ vec3 i=floor(p),f=fract(p); f=f*f*(3.-2.*f); vec2 e=vec2(0,1);
  return mix(mix(mix(h3(i),h3(i+e.yxx),f.x),mix(h3(i+e.xyx),h3(i+e.yyx),f.x),f.y),mix(mix(h3(i+e.xxy),h3(i+e.yxy),f.x),mix(h3(i+e.xyy),h3(i+e.yyy),f.x),f.y),f.z); }
float fbm(vec2 p){ return n(p)*.5+n(p*2.03+3.1)*.27+n(p*4.1+7.7)*.15+n(p*8.3)*.08; }
float fbm3(vec3 p){ return n3(p)*.55+n3(p*2.1+5.)*.28+n3(p*4.3)*.17; }
float stars(vec3 d,float s){ vec3 p=d*s,i=floor(p); float r=h3(i); vec3 c=vec3(h3(i+7.),h3(i+13.),h3(i+29.))*.6+.2; return step(.93,r)*smoothstep(.16,.0,length(fract(p)-c))*(.55+.45*sin(uTime*(1.+r*3.)+r*90.)); }`;

/** [ชื่อฟังก์ชัน, โค้ด] เรียงตามหมายเลขฉาก เริ่มที่ 1 */
const SCENES: [string, string][] = [
  ['space', `vec3 space(vec3 d){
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
  return c; }`],
  ['sea', `vec3 sea(vec3 d){
  float y=d.y; vec3 c=mix(vec3(.0,.09,.2),vec3(.02,.38,.55),smoothstep(-.35,.55,y)); c=mix(c,vec3(.45,.95,.95),smoothstep(.45,1.,y)*.7);
  float a=atan(d.x,-d.z); float ray=n(vec2(a*7.+uTime*.12,uTime*.1))*n(vec2(a*15.-uTime*.18,3.)); c+=vec3(.25,.75,.75)*ray*smoothstep(-.3,.6,y)*.75;
  if(y<-.01){ vec2 p=uEye.xz+d.xz*(uEye.y+5.)/-y; float t=length(p-uEye.xz); vec2 w=p*.55; float k=0.; for(int i=0;i<3;i++){ w+=vec2(sin(w.y*1.3+uTime*.7),cos(w.x*1.4-uTime*.6))*.6; k+=1./(1.+22.*abs(sin(w.x)*cos(w.y))); }
    float du=n(p*vec2(.5,2.2)+n(p*.4)*3.); vec3 s=mix(vec3(.05,.28,.33),vec3(.28,.55,.48),du*.7)+vec3(.35,.8,.7)*k*.22; c=mix(s,c,smoothstep(9.,42.,t)); }
  return c; }`],
  ['lava', `vec3 lava(vec3 d){
  float f=fbm3(d*vec3(2.5,5.,2.5)+vec3(0,-uTime*.05,uTime*.03)); vec3 c=mix(vec3(.55,.1,.02),vec3(.035,.01,.03),smoothstep(-.02,.42,d.y)); c=mix(c,vec3(.02,.008,.02),smoothstep(.45,.75,f)*.8); c+=vec3(.9,.25,.03)*smoothstep(.16,.0,abs(d.y))*.55;
  float a=atan(d.x,-d.z), m=.05+.13*n(vec2(a*3.,1.))+.05*n(vec2(a*11.,4.)); if(d.y<m) c=mix(vec3(.05,.012,.02),vec3(.5,.1,.02),smoothstep(m,0.,d.y)*.5);
  if(d.y<-.005){ vec2 p=uEye.xz+d.xz*(uEye.y+5.)/-d.y; float t=length(p-uEye.xz); vec2 q=p*.32; vec2 w=vec2(fbm(q+uTime*.03),fbm(q+vec2(5.2,1.3)-uTime*.025)); float v=fbm(q*1.3+w*2.6);
    float crack=smoothstep(.035,.0,abs(v-.5)); float hot=smoothstep(.62,.86,v); vec3 s=mix(vec3(.035,.012,.018),vec3(.14,.03,.02),n(p*2.)); s=mix(s,vec3(.95,.22,.02),crack); s=mix(s,vec3(1.,.55,.08),hot); s+=vec3(1.,.8,.3)*hot*hot*.5; s*=.85+.15*sin(uTime*1.4+v*9.); c=mix(s,c,smoothstep(14.,60.,t)); }
  return c; }`],
  ['loy', `vec3 loySky(vec3 d){
  vec3 c=mix(vec3(.17,.09,.36),vec3(.012,.018,.1),smoothstep(-.02,.6,d.y)); c+=vec3(.55,.2,.3)*smoothstep(.22,.0,d.y)*.4; c+=(stars(d,44.)+stars(d,80.)*.6)*smoothstep(.02,.25,d.y);
  vec3 M=normalize(vec3(-.27,.095,-.95)); float g=acos(clamp(dot(d,M),-1.,1.)); float cr=fbm(d.xy*16.); c+=vec3(1.,.83,.55)*(exp(-g*7.)*.5); c=mix(c,vec3(1.,.93,.74)*(.78+.3*cr),smoothstep(.108,.103,g));
  float cl=fbm(vec2(d.x*3.+uTime*.01,d.y*11.)); c=mix(c,vec3(.32,.2,.45),smoothstep(.5,.75,cl)*.5*smoothstep(.0,.15,d.y));
  float a=atan(d.x,-d.z), m=.018+.055*n(vec2(a*3.2,7.))+.02*n(vec2(a*11.,2.)); if(d.y<m&&d.y>=-.001) c=mix(vec3(.02,.02,.07),vec3(.12,.08,.22),smoothstep(m,.0,d.y)); return c; }
vec3 loy(vec3 d){ if(d.y>-.001) return loySky(d);
  vec2 p=uEye.xz+d.xz*(uEye.y+5.)/-d.y; float t=length(p-uEye.xz); vec2 q=p*.9; float e=.12; float k=n(q+uTime*.35)+n(q*2.3-uTime*.5)*.5; float kx=n(q+vec2(e,0)+uTime*.35)+n((q+vec2(e,0))*2.3-uTime*.5)*.5, ky=n(q+vec2(0,e)+uTime*.35)+n((q+vec2(0,e))*2.3-uTime*.5)*.5;
  vec3 N=normalize(vec3((k-kx)*1.1,1.6,(k-ky)*1.1)); vec3 r=reflect(d,N); r.y=abs(r.y)+.01; r=normalize(r); float fr=.18+.82*pow(1.-max(dot(-d,N),0.),3.); vec3 c=mix(vec3(.01,.05,.13),loySky(r),fr); return mix(c,loySky(normalize(vec3(d.x,.004,d.z))),smoothstep(60.,190.,t)); }`],
  ['royal', `vec3 cloudsAt(vec3 d,vec3 c,vec3 lit,float cover){ if(d.y<.015) return c; vec2 p=d.xz/(d.y+.1)*.9+uTime*.006; float f=fbm(p)*.7+fbm(p*2.7+4.)*.3; float k=smoothstep(cover,cover+.24,f)*smoothstep(.015,.14,d.y); return mix(c,lit*(.75+.5*fbm(p*1.5+9.)),k*.8); }
vec3 royalSky(vec3 d){
  float y=max(d.y,0.); vec3 c=mix(vec3(1.,.5,.2),vec3(.16,.13,.42),smoothstep(0.,.55,y)); c=mix(c,vec3(.85,.24,.32),smoothstep(.0,.2,y)*smoothstep(.45,.15,y)*.6);
  vec3 S=normalize(vec3(-.34,.1,-1.)); float g=acos(clamp(dot(d,S),-1.,1.)); c+=vec3(1.,.62,.24)*exp(-g*3.6)*.9; c=mix(c,vec3(1.6,1.25,.75),smoothstep(.062,.055,g)); c=cloudsAt(d,c,vec3(1.,.58,.42),.46);
  float a=atan(d.x,-d.z)*5.,i=floor(a),f=fract(a)-.5; float hh=.05+.12*h(vec2(i,3.)); float t=clamp(1.-d.y/hh,0.,1.); float w=.05+.32*t*t+.05*step(.62,t); float sp=step(abs(f),w*step(.0,hh-d.y)); float wall=step(d.y,.022+.008*step(.5,fract(a*4.))); if(d.y>-.002&&max(sp,wall)>.5) c=mix(vec3(.24,.07,.14),vec3(.75,.32,.2),smoothstep(.1,.0,d.y)*.55+exp(-g*3.)*.25); return c; }
vec3 royal(vec3 d){ if(d.y>-.002) return royalSky(d);
  vec2 p=uEye.xz+d.xz*(uEye.y+4.2)/-d.y; float t=length(p-uEye.xz); vec2 q=p/3.2; vec2 f=abs(fract(q)-.5); float line=smoothstep(.488,.497,max(f.x,f.y)); float dia=smoothstep(.17,.155,f.x+f.y); float chk=mod(floor(q.x)+floor(q.y),2.);
  float v=1.-abs(sin((p.x*.4+p.y*.6+fbm(p*.7)*4.))); vec3 s=mix(vec3(.2,.045,.06),vec3(.62,.5,.4),chk); s=mix(s,s*.6,pow(v,8.)*.6); s=mix(s,vec3(.9,.6,.18),max(line,dia*.9));
  vec3 r=vec3(d.x,-d.y,d.z); float fr=.16+.7*pow(1.+d.y,4.); vec3 c=mix(s*vec3(.62,.46,.44),royalSky(r),fr); return mix(c,royalSky(normalize(vec3(d.x,.01,d.z))),smoothstep(70.,210.,t)*.8); }`],
  ['cafe', `vec3 cafeSky(vec3 d){
  float y=max(d.y,0.); vec3 c=mix(vec3(1.,.86,.66),vec3(.3,.58,.9),smoothstep(0.,.5,y)); vec3 S=normalize(vec3(.42,.2,-1.)); float g=acos(clamp(dot(d,S),-1.,1.)); c+=vec3(1.,.75,.4)*exp(-g*4.)*.8; c=mix(c,vec3(1.7,1.5,1.1),smoothstep(.06,.045,g));
  if(d.y>.02){ vec2 p=d.xz/(d.y+.12)+uTime*.008; float f=fbm(p)*.7+fbm(p*2.6)*.3; c=mix(c,vec3(1.,.97,.93),smoothstep(.5,.72,f)*.75*smoothstep(.02,.2,d.y)); }
  float a=atan(d.x,-d.z); for(int i=0;i<4;i++){ float k=float(i); float m=.17-.036*k+.085*n(vec2(a*(2.2+k*1.3)+k*7.,k))+.02*n(vec2(a*(11.+k*6.),k+4.)); float e=smoothstep(m+.002,m-.002,d.y); vec3 hill=mix(vec3(.55,.68,.82),vec3(.13,.33,.24),k/3.); float mist=smoothstep(m,m-.1,d.y)*(.75-.1*k)*(.7+.5*fbm(vec2(a*5.+uTime*.02*(k+1.),d.y*16.))); hill=mix(hill,vec3(1.,.93,.84),clamp(mist,0.,.95)); c=mix(c,hill,e); } return c; }
vec3 cafe(vec3 d){ if(d.y>-.002) return cafeSky(d);
  vec2 p=uEye.xz+d.xz*(uEye.y+7.)/-d.y; float t=length(p-uEye.xz); vec2 q=p/3.,i=floor(q),f=fract(q)-.5; if(mod(i.x+i.y,2.)>.5) f=vec2(-f.y,f.x); float r=length(f),an=atan(f.y,f.x);
  float petal=smoothstep(.02,-.02,r-.2-.09*cos(an*4.)); float ring=smoothstep(.025,.0,abs(r-.38)); float corner=smoothstep(.02,-.02,.24-length(abs(f)-.5)); vec3 s=vec3(.86,.78,.64); s=mix(s,vec3(.16,.42,.4),petal); s=mix(s,vec3(.68,.24,.15),ring); s=mix(vec3(.18,.36,.42),s,corner); s*=.86+.2*n(p*3.); vec2 g=abs(fract(q)-.5); s*=1.-.45*smoothstep(.485,.497,max(g.x,g.y));
  vec3 rr=cafeSky(normalize(vec3(d.x,-d.y+.05,d.z))); vec3 c=mix(s*vec3(.66,.6,.56),rr,.06+.4*pow(1.+d.y,5.)); return mix(c,cafeSky(normalize(vec3(d.x,.004,d.z))),smoothstep(30.,90.,t)); }`],
  ['himmapan', `vec3 himSky(vec3 d){
  float y=max(d.y,0.); vec3 c=mix(vec3(.05,.24,.3),vec3(.02,.02,.1),smoothstep(0.,.5,y)); c+=(stars(d,50.)+stars(d,90.)*.6)*smoothstep(.04,.3,d.y);
  for(int i=0;i<3;i++){ float k=float(i); float a=atan(d.x,-d.z); float w=fbm(vec2(a*2.4+uTime*.035+k*5.,k*3.)); float b=d.y-.16-.34*w-k*.07; float cu=exp(-max(b,0.)*7.)*smoothstep(-.012,.02,b); float st=.45+.75*n(vec2(a*38.+k*9.+w*7.,uTime*.25)); c+=mix(vec3(.1,1.,.6),vec3(.75,.2,1.),clamp(b*4.+k*.25,0.,1.))*cu*st*.55; }
  float a=atan(d.x,-d.z); for(int i=0;i<3;i++){ float k=float(i); float s=5.+k*3.; float x=a*s+k*2.7,id=floor(x),f=fract(x)-.5; float R=h(vec2(id,k)); float hh=.2-.045*k+.1*R; float tr=.035+.05*pow(clamp(1.-d.y/hh,0.,1.),4.); float cx=f+.05*sin(d.y*22.+R*9.); float trunk=step(abs(cx),tr)*step(d.y,hh); float crown=step(length(vec2(f*1.05,(d.y-hh)*(5.5+k*2.)))+.14*n(vec2(x*7.,d.y*42.)),.44); float gr=step(d.y,.02+.02*n(vec2(a*14.,k)));
    float m=max(max(trunk,crown),gr); vec3 t=mix(vec3(.08,.3,.34),vec3(.01,.045,.07),(k+1.)/3.); t+=vec3(.15,.9,.75)*step(.86,n(vec2(x*16.,d.y*95.)))*crown*.55; c=mix(c,t,m); } c+=vec3(.1,.5,.5)*exp(-abs(d.y)*17.)*.45; return c; }
vec3 himmapan(vec3 d){ if(d.y>-.002) return himSky(d);
  vec2 p=uEye.xz+d.xz*(uEye.y+6.5)/-d.y; float t=length(p-uEye.xz); float e=.14; vec2 q=p*.7; float k=n(q+uTime*.25)+n(q*2.4-uTime*.35)*.4,kx=n(q+vec2(e,0)+uTime*.25)+n((q+vec2(e,0))*2.4-uTime*.35)*.4,ky=n(q+vec2(0,e)+uTime*.25)+n((q+vec2(0,e))*2.4-uTime*.35)*.4;
  vec3 N=normalize(vec3((k-kx)*.7,1.7,(k-ky)*.7)); vec3 r=reflect(d,N); r.y=abs(r.y)+.01; vec3 c=mix(vec3(.01,.1,.13),himSky(normalize(r)),.25+.7*pow(1.-max(dot(-d,N),0.),3.)); float mist=fbm(p*.12+uTime*.03); c=mix(c,vec3(.12,.5,.52),smoothstep(.42,.8,mist)*.4); c+=vec3(.2,1.,.8)*step(.985,h(floor(p*1.3)))*(.5+.5*sin(uTime*1.5+p.x*3.))*smoothstep(.4,.0,length(fract(p*1.3)-.5))*.9; return mix(c,himSky(normalize(vec3(d.x,.004,d.z))),smoothstep(35.,120.,t)); }`],
  ['run', `vec3 runSky(vec3 d){
  float y=max(d.y,0.); vec3 c=mix(uLow,uTop,pow(clamp(y*1.9,0.,1.),.62)); vec3 S=normalize(vec3(-.32,.2+.05*uMood.y,-1.)); float g=acos(clamp(dot(d,S),-1.,1.)); float day=1.-uMood.x;
  c+=vec3(1.,.7,.4)*exp(-g*4.)*.75*day; c=mix(c,vec3(1.7,1.45,1.05),smoothstep(.075,.06,g)*day); c+=(stars(d,50.)+stars(d,95.)*.6)*uMood.x*smoothstep(.02,.25,d.y);
  float m=smoothstep(.1,.094,g)*uMood.x; c=mix(c,vec3(.85,.97,1.1)*(.8+.3*n(d.xy*40.)),m); c+=vec3(.3,.75,.85)*exp(-g*7.)*uMood.x*.6;
  if(d.y>.02){ vec2 p=d.xz/(d.y+.14)*1.1+uTime*.008; float f=fbm(p)*.72+fbm(p*2.6+3.)*.28; float k=smoothstep(.46,.68,f)*smoothstep(.02,.18,d.y); c=mix(c,mix(vec3(1.),uLow*1.25,.35+.4*uMood.y),k*mix(.9,.12,uMood.x)); }
  vec3 w=vec3(normalize(d.xz+1e-5),0.); for(int i=0;i<3;i++){ float k=float(i); float r=.11-.03*k+.07*n3(w*(3.+k*2.)+k*7.)+.016*n3(w*(18.+k*9.)); vec3 t=mix(uLow,uTop*vec3(.45,.75,.7),(.25+k*.22)*smoothstep(-.01,.075,d.y)); c=mix(c,t,smoothstep(r+.002,r-.002,d.y)); }
  return c; }
vec3 run(vec3 d){ if(d.y>.0) return runSky(d);
  vec2 p=uEye.xz+d.xz*(uEye.y+1.1)/max(-d.y,.0006); float t=length(p-uEye.xz); float e=.1; vec2 q=p*.9+vec2(0.,uTime*.25); float k=n(q)+n(q*2.3-uTime*.4)*.45,kx=n(q+vec2(e,0))+n((q+vec2(e,0))*2.3-uTime*.4)*.45,kz=n(q+vec2(0,e))+n((q+vec2(0,e))*2.3-uTime*.4)*.45;
  vec3 N=normalize(vec3((k-kx)*.8,1.5,(k-kz)*.8)); vec3 r=reflect(d,N); r.y=abs(r.y)+.01; float fr=.12+.75*pow(1.-max(dot(-d,N),0.),4.);
  vec3 deep=mix(vec3(.02,.24,.24),vec3(.015,.1,.15),uMood.x); deep=mix(deep,vec3(.2,.16,.12),uMood.y*.5); vec3 c=mix(deep,runSky(normalize(r)),fr); c+=mix(vec3(1.),vec3(.3,1.,.9),uMood.x)*smoothstep(1.22,1.4,k)*.22;
  return mix(c,uLow,smoothstep(30.,130.,t)); }`],
  ['air', `vec3 air(vec3 d){
  float y=clamp(d.y*.5+.5,0.,1.); vec3 c=mix(uLow,uTop,smoothstep(.36,.86,y)); vec2 w2=normalize(d.xz+1e-5);
  vec3 S=normalize(vec3(.5,.24,-.8)); float g=acos(clamp(dot(d,S),-1.,1.)); c+=vec3(1.,.72,.42)*exp(-g*3.4)*.6*(1.-uMood.x*.6); c=mix(c,vec3(1.8,1.6,1.25),smoothstep(.07,.058,g));
  c+=(stars(d,46.)+stars(d,90.)*.7)*uMood.x*1.3; float neb=fbm3(d*2.6+uTime*.01); c+=(vec3(.35,.08,.5)*smoothstep(.45,.85,neb)+vec3(.02,.2,.45)*smoothstep(.5,.9,fbm3(d*3.3+8.)))*uMood.x;
  float w=1.-uMood.x; for(int i=0;i<3;i++){ float k=float(i); vec3 p=vec3(w2*(1.6+k*.8)+uTime*.004*(k+1.)+k*4.,(d.y+.12*k-.05+uMood.z*.4)*(5.+k*2.)); float f=fbm3(p)*.72+fbm3(p*2.7)*.28; c=mix(c,mix(vec3(1.),uLow*1.2,.3),smoothstep(.5,.72,f)*w*(.55-.1*k)*smoothstep(.75,.2,abs(d.y))); }
  float cy=-.22-.25*uMood.z; if(d.y<cy&&uMood.y>.001){ vec2 p=d.xz/(-d.y)*3.+uTime*.01; float f=fbm(p)*.7+fbm(p*2.5)*.3; vec3 cl=mix(uLow*.8,vec3(1.05),f*1.15); c=mix(c,mix(cl,cl*vec3(.35,.5,.95),uMood.x),uMood.y*smoothstep(cy,cy-.16,d.y)*(.55+.6*f)); }
  return c; }`],
];

export function scenicSky(kind: number) {
  const [name, code] = SCENES[kind - 1];
  return `${COMMON}
${code}
void main(){ vec3 d=normalize(uF+uR*vUv.x+uU*vUv.y); vec3 c=${name}(d); c=c/(1.+c*.22)*1.12; o=vec4(pow(clamp(c,0.,1.),vec3(1./2.2)),1.); }`;
}
