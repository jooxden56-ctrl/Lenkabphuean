import { scenicSky } from './skies.ts';
import { Geo, STRIDE, identity, lookAt, multiply, normalize, ortho, rgb, type Mat4, type Vec3 } from './geo.ts';

const SHADOW_SIZE = 2048;

const VS = `#version 300 es
layout(location=0) in vec3 aPos; layout(location=1) in vec3 aNormal; layout(location=2) in vec3 aColor; layout(location=3) in vec2 aMat;
uniform mat4 uView, uModel, uLight; uniform vec3 uTint, uEye; uniform float uBend;
out vec3 vPos, vNormal, vColor, vLocal; out vec4 vShadow; out float vGloss;
void main(){ vec4 p=uModel*vec4(aPos,1.); vPos=p.xyz; vLocal=aPos; vNormal=mat3(uModel)*aNormal; vColor=mix(aColor,uTint*aColor,aMat.x); vGloss=aMat.y; vShadow=uLight*p; vec2 far=p.xz-uEye.xz; p.y-=uBend*dot(far,far); gl_Position=uView*p; }`;
const FS = `#version 300 es
precision highp float; precision highp sampler2DShadow;
in vec3 vPos, vNormal, vColor, vLocal; in vec4 vShadow; in float vGloss;
uniform highp vec3 uEye; uniform vec3 uSun, uFog, uSkyLight, uGroundLight; uniform vec2 uFogRange; uniform float uAlpha, uAdd; uniform sampler2DShadow uShadow;
out vec4 o;
float h3(vec3 p){ p=fract(p*vec3(.1031,.1030,.0973)); p+=dot(p,p.yzx+33.33); return fract((p.x+p.y)*p.z); }
float n3(vec3 p){ vec3 i=floor(p),f=fract(p); f=f*f*(3.-2.*f); vec2 e=vec2(0,1);
  return mix(mix(mix(h3(i),h3(i+e.yxx),f.x),mix(h3(i+e.xyx),h3(i+e.yyx),f.x),f.y),mix(mix(h3(i+e.xxy),h3(i+e.yxy),f.x),mix(h3(i+e.xyy),h3(i+e.yyy),f.x),f.y),f.z); }
void main(){
  vec3 n=normalize(vNormal), v=normalize(uEye-vPos), h=normalize(uSun+v);
  float nl=dot(n,uSun);
  vec3 s=vShadow.xyz*.5+.5; float lit=1.;
  if(s.x>0.&&s.x<1.&&s.y>0.&&s.y<1.&&s.z<1.){ lit=0.; float b=.0012+.002*(1.-clamp(nl,0.,1.)); for(int x=-1;x<=1;x++) for(int y=-1;y<=1;y++) lit+=texture(uShadow,vec3(s.xy+vec2(x,y)/${SHADOW_SIZE}.,s.z-b)); lit/=9.;
    float edge=max(abs(vShadow.x),abs(vShadow.y)); lit=mix(lit,1.,smoothstep(.85,1.,edge)); }
  float d=max(nl,0.)*lit; float fin=floor(vGloss*.1+.001), raw=vGloss-fin*10., gloss=min(raw,1.);
  vec3 light=vec3(1.12,1.04,.9)*d+mix(uGroundLight,uSkyLight,n.y*.5+.5)*.62;
  vec3 base=pow(vColor,vec3(1.08));
  if(fin==1.){ vec3 q=vLocal+20.; float w=n3(q*vec3(.5,2.4,2.4))*3.; float ring=sin((q.z*1.7+q.y*1.3+w)*6.5)*.5+.5; base*=mix(.66,1.12,ring)*(.84+.32*n3(q*vec3(3.,34.,34.))); }
  if(fin==2.){ vec3 q=vLocal+30.; float w=n3(q*1.3)*2.6+n3(q*3.1)*1.1; float vein=1.-abs(sin((q.x*.8+q.z*1.1+w)*2.1)); base=mix(base*(.93+.12*n3(q*2.)),base*.52,pow(vein,9.)*.75); }
  vec3 c=base*light;
  if(fin==3.){ vec3 r=reflect(-v,n); float e=smoothstep(-.35,.55,r.y); vec3 env=mix(uGroundLight*.5,uSkyLight*1.15,e)+vec3(1.,.92,.78)*pow(max(0.,1.-abs(r.y-.16)*3.4),2.)*.9+vec3(1.)*smoothstep(.72,.98,dot(r,uSun))*lit*1.1; c=base*(light*.42+env*.95)+vec3(.015); }
  if(fin==4.) c=base*(light*.72+vec3(.3)+uSkyLight*.25*(1.-abs(dot(n,v))))+base*base*pow(clamp(dot(-v,uSun)*.5+.5,0.,1.),2.)*.35;
  float nh=max(dot(n,h),0.); c+=vec3(1.,.97,.9)*(pow(nh,70.)*1.5+pow(nh,14.)*.14)*gloss*lit*step(0.,nl);
  c+=uSkyLight*pow(1.-max(dot(n,v),0.),3.)*(.08+gloss*.26);
  if(fin<.5&&raw>1.5) c=vColor*1.35;
  if(uAdd>.5){ o=vec4(pow(clamp(vColor*uAlpha,0.,1.),vec3(1./1.6)),1.); return; }
  float a=uAlpha<1.?mix(uAlpha,1.,pow(1.-abs(dot(n,v)),3.)*.55):1.;
  c=mix(c,uFog,smoothstep(uFogRange.x,uFogRange.y,distance(uEye,vPos)));
  c=c/(1.+c*.22)*1.12; o=vec4(pow(clamp(c,0.,1.),vec3(1./2.2)),a);
}`;
const SKY_VS = `#version 300 es
out vec2 vUv; void main(){ vec2 p=vec2((gl_VertexID<<1)&2,gl_VertexID&2)*2.-1.; vUv=p; gl_Position=vec4(p,1.,1.); }`;
const SKY_FS = `#version 300 es
precision highp float; in vec2 vUv; uniform vec3 uF,uR,uU,uTop,uLow; out vec4 o;
float h(vec2 p){ p=fract(p*vec2(123.34,456.21)); p+=dot(p,p+45.32); return fract(p.x*p.y); }
float n(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f); return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x),f.y); }
void main(){ vec3 d=normalize(uF+uR*vUv.x+uU*vUv.y); float y=max(d.y,0.); vec3 c=mix(uLow,uTop,pow(clamp(y*1.7,0.,1.),.6));
  if(d.y>.02){ vec2 p=d.xz/(d.y+.12)*1.3; float f=n(p)*.5+n(p*2.1+4.)*.28+n(p*4.3)*.14+n(p*8.7)*.08; c=mix(c,vec3(1.),smoothstep(.5,.72,f)*.85*smoothstep(.02,.16,d.y)); }
  c=c/(1.+c*.22)*1.12; o=vec4(pow(clamp(c,0.,1.),vec3(1./2.2)),1.); }`;
const DEPTH_VS = `#version 300 es
layout(location=0) in vec3 aPos; uniform mat4 uLight,uModel; void main(){ gl_Position=uLight*uModel*vec4(aPos,1.); }`;
const DEPTH_FS = `#version 300 es
precision lowp float; void main(){}`;

export interface Mesh { vao: WebGLVertexArrayObject; count: number; buffers: WebGLBuffer[] }
export interface Item { mesh: Mesh; model?: Mat4; tint?: Vec3; shadow?: boolean; /** น้อยกว่า 1 = แก้ว */ alpha?: number; /** บวกแสงลงบนภาพ สีดำคือโปร่งใส */ glow?: boolean }
export interface Frame {
  projection: Mat4; eye: Vec3; target: Vec3; up?: Vec3;
  /** บริเวณที่คำนวณเงา */
  shadowCenter: Vec3; shadowRadius: number;
  items: Item[];
  /** วินาที ใช้กับท้องฟ้าที่เคลื่อนไหว */
  time?: number;
  /** โลกโค้งลงตามระยะห่างจากกล้อง */
  bend?: number;
}
/** สีของฉากที่เปลี่ยนได้ระหว่างเล่น mood คือค่าที่แต่ละท้องฟ้าใช้เอง */
export interface Tone { top: Vec3; horizon: Vec3; skyLight: Vec3; groundLight: Vec3; mood: Vec3; fog?: [number, number] }
export interface Look { top: string; horizon: string; skyLight: string; groundLight: string; fog: [number, number]; sun: Vec3; /** ฉากพิเศษแทนท้องฟ้าธรรมดา */ scenic?: number }

const WHITE: Vec3 = [1, 1, 1];
const NO_MOVE = identity();

export class Renderer {
  private gl: WebGL2RenderingContext;
  private main: Program;
  private sky: Program | null;
  private depth: Program;
  private shadowTexture: WebGLTexture;
  private shadowBuffer: WebGLFramebuffer;
  private empty: WebGLVertexArrayObject;
  private look: { top: Vec3; horizon: Vec3; skyLight: Vec3; groundLight: Vec3; fog: [number, number]; sun: Vec3; scenic: number; mood: Vec3 };
  private size = { w: 1, h: 1, max: 1 };
  private quality = 1;
  private slow = 0;
  width = 1;
  height = 1;
  viewProjection = identity();

  constructor(canvas: HTMLCanvasElement, look: Look, options = { sky: true }) {
    const gl = canvas.getContext('webgl2', { antialias: true, alpha: !options.sky, powerPreference: 'high-performance' });
    if (!gl) throw new Error('no-webgl2');
    this.gl = gl;
    this.main = new Program(gl, VS, FS);
    this.depth = new Program(gl, DEPTH_VS, DEPTH_FS);
    this.sky = options.sky ? new Program(gl, SKY_VS, look.scenic ? scenicSky(look.scenic) : SKY_FS) : null;
    this.look = { top: rgb(look.top), horizon: rgb(look.horizon), skyLight: rgb(look.skyLight), groundLight: rgb(look.groundLight), fog: look.fog, sun: normalize(look.sun), scenic: look.scenic ?? 0, mood: [0, 0, 0] };
    this.empty = gl.createVertexArray()!;
    this.shadowTexture = gl.createTexture()!;
    gl.bindTexture(gl.TEXTURE_2D, this.shadowTexture);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.DEPTH_COMPONENT24, SHADOW_SIZE, SHADOW_SIZE, 0, gl.DEPTH_COMPONENT, gl.UNSIGNED_INT, null);
    for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE], [gl.TEXTURE_COMPARE_MODE, gl.COMPARE_REF_TO_TEXTURE], [gl.TEXTURE_COMPARE_FUNC, gl.LEQUAL]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
    this.shadowBuffer = gl.createFramebuffer()!;
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.shadowBuffer);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, this.shadowTexture, 0);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.enable(gl.DEPTH_TEST);
  }

  setTone(t: Tone) { Object.assign(this.look, t); }

  upload(geo: Geo): Mesh {
    const gl = this.gl, vao = gl.createVertexArray()!, buffers = [gl.createBuffer()!, gl.createBuffer()!];
    gl.bindVertexArray(vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, buffers[0]);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(geo.vertices), gl.STATIC_DRAW);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, buffers[1]);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint32Array(geo.indices), gl.STATIC_DRAW);
    [3, 3, 3, 2].reduce((offset, size, i) => {
      gl.enableVertexAttribArray(i);
      gl.vertexAttribPointer(i, size, gl.FLOAT, false, STRIDE * 4, offset);
      return offset + size * 4;
    }, 0);
    gl.bindVertexArray(null);
    return { vao, count: geo.indices.length, buffers };
  }

  /** เครื่องที่วาดไม่ทันจะค่อย ๆ ลดความละเอียดลง เพื่อให้ภาพลื่นก่อนคมชัด */
  adapt(dt: number) {
    this.slow = this.slow * 0.96 + (dt > 26 && dt < 200 ? 0.04 : 0);
    if (this.slow < 0.7 || this.quality <= 0.4) return;
    this.slow = 0;
    this.quality *= 0.75;
    this.resize(this.size.w, this.size.h, this.size.max);
  }

  resize(cssWidth: number, cssHeight: number, maxPixels: number) {
    this.size = { w: cssWidth, h: cssHeight, max: maxPixels };
    const canvas = this.gl.canvas as HTMLCanvasElement;
    const dpr = Math.min(devicePixelRatio || 1, 2, Math.sqrt(maxPixels / Math.max(1, cssWidth * cssHeight))) * Math.sqrt(this.quality);
    this.width = cssWidth;
    this.height = cssHeight;
    canvas.width = Math.max(1, Math.round(cssWidth * dpr));
    canvas.height = Math.max(1, Math.round(cssHeight * dpr));
  }

  /** จุดในฉากเป็นพิกเซลบนหน้าจอ คืน null ถ้าอยู่หลังกล้อง */
  project([x, y, z]: Vec3): { x: number; y: number; depth: number } | null {
    const m = this.viewProjection, w = m[3] * x + m[7] * y + m[11] * z + m[15];
    if (w <= 0) return null;
    return {
      x: ((m[0] * x + m[4] * y + m[8] * z + m[12]) / w * 0.5 + 0.5) * this.width,
      y: (0.5 - (m[1] * x + m[5] * y + m[9] * z + m[13]) / w * 0.5) * this.height,
      depth: w,
    };
  }

  draw(f: Frame) {
    const gl = this.gl, canvas = gl.canvas, { sun } = this.look;
    const view = lookAt(f.eye, f.target, f.up);
    this.viewProjection = multiply(f.projection, view);
    const c = f.shadowCenter, r = f.shadowRadius;
    // ปัดตำแหน่งให้ตรงพิกเซลของ shadow map ขอบเงาจะได้ไม่สั่นตอนกล้องเคลื่อน
    const step = (r * 2) / SHADOW_SIZE * 8;
    const cc: Vec3 = [Math.round(c[0] / step) * step, c[1], Math.round(c[2] / step) * step];
    const light = multiply(ortho(r, r, 0.1, r * 6), lookAt([cc[0] + sun[0] * r * 3, cc[1] + sun[1] * r * 3, cc[2] + sun[2] * r * 3], cc));

    gl.bindFramebuffer(gl.FRAMEBUFFER, this.shadowBuffer);
    gl.viewport(0, 0, SHADOW_SIZE, SHADOW_SIZE);
    gl.clear(gl.DEPTH_BUFFER_BIT);
    this.depth.use().mat('uLight', light);
    for (const i of f.items) if (i.shadow !== false && !i.glow) { this.depth.mat('uModel', i.model ?? NO_MOVE); this.drawMesh(i.mesh); }

    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, canvas.width, canvas.height);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    const p = this.main.use();
    p.mat('uView', this.viewProjection).mat('uLight', light);
    p.vec('uEye', f.eye).vec('uSun', sun).vec('uFog', this.look.horizon).vec('uSkyLight', this.look.skyLight).vec('uGroundLight', this.look.groundLight);
    gl.uniform1f(p.at('uBend'), f.bend ?? 0);
    gl.uniform2f(p.at('uFogRange'), ...this.look.fog);
    const paint = (i: Item) => { p.mat('uModel', i.model ?? NO_MOVE).vec('uTint', i.tint ?? WHITE); gl.uniform1f(p.at('uAlpha'), i.alpha ?? 1); this.drawMesh(i.mesh); };
    gl.uniform1f(p.at('uAdd'), 0);
    for (const i of f.items) if (!i.glow && (i.alpha ?? 1) >= 1) paint(i);

    if (this.sky) {
      const tx = 1 / f.projection[0], ty = 1 / f.projection[5];
      gl.depthFunc(gl.LEQUAL);
      this.sky.use().vec('uF', [-view[2], -view[6], -view[10]]).vec('uR', [view[0] * tx, view[4] * tx, view[8] * tx]).vec('uU', [view[1] * ty, view[5] * ty, view[9] * ty]).vec('uTop', this.look.top).vec('uEye', f.eye).vec('uLow', this.look.horizon).vec('uMood', this.look.mood).vec('uSunAt', sun);
      gl.uniform1f(this.sky.at('uTime'), f.time ?? 0);
      gl.bindVertexArray(this.empty);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      gl.depthFunc(gl.LESS);
    }

    const depthOf = (i: Item) => { const m = i.model ?? NO_MOVE; return Math.hypot(m[12] - f.eye[0], m[13] - f.eye[1], m[14] - f.eye[2]); };
    const glass = f.items.filter((i) => !i.glow && (i.alpha ?? 1) < 1).sort((a, b) => depthOf(b) - depthOf(a)), glows = f.items.filter((i) => i.glow);
    if (glass.length + glows.length === 0) return;
    this.main.use();
    gl.enable(gl.BLEND);
    gl.depthMask(false);
    gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA, gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    glass.forEach(paint);
    gl.blendFunc(gl.ONE, gl.ONE);
    gl.uniform1f(p.at('uAdd'), 1);
    glows.forEach(paint);
    gl.depthMask(true);
    gl.disable(gl.BLEND);
  }
  /** ลบ mesh ที่ไม่ใช้แล้ว */
  remove(m: Mesh) {
    this.gl.deleteVertexArray(m.vao);
    m.buffers.forEach((b) => this.gl.deleteBuffer(b));
  }
  private drawMesh(m: Mesh) {
    this.gl.bindVertexArray(m.vao);
    this.gl.drawElements(this.gl.TRIANGLES, m.count, this.gl.UNSIGNED_INT, 0);
  }
  /** คืนหน่วยความจำการ์ดจอทันที เบราว์เซอร์มือถือเปิดพร้อมกันได้ไม่กี่จอ */
  dispose() { this.gl.getExtension('WEBGL_lose_context')?.loseContext(); }
}

class Program {
  private gl: WebGL2RenderingContext;
  private program: WebGLProgram;
  private locations = new Map<string, WebGLUniformLocation | null>();
  constructor(gl: WebGL2RenderingContext, vs: string, fs: string) {
    this.gl = gl;
    this.program = gl.createProgram()!;
    for (const [type, source] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]] as const) {
      const shader = gl.createShader(type)!;
      gl.shaderSource(shader, source);
      gl.compileShader(shader);
      if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS) && !gl.isContextLost()) throw new Error(gl.getShaderInfoLog(shader) ?? 'shader');
      gl.attachShader(this.program, shader);
    }
    gl.linkProgram(this.program);
  }
  at(name: string) {
    if (!this.locations.has(name)) this.locations.set(name, this.gl.getUniformLocation(this.program, name));
    return this.locations.get(name)!;
  }
  use() { this.gl.useProgram(this.program); return this; }
  mat(name: string, m: Mat4) { this.gl.uniformMatrix4fv(this.at(name), false, m); return this; }
  vec(name: string, v: Vec3) { this.gl.uniform3f(this.at(name), ...v); return this; }
}
