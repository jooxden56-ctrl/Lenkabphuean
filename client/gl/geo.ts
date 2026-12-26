/** ตัวสร้างโมเดลจากรูปทรงพื้นฐาน รวมทุกชิ้นเป็น mesh เดียวเพื่อวาดด้วยคำสั่งเดียว */
export type Vec3 = [number, number, number];
export type Mat4 = Float32Array;

export const identity = (): Mat4 => new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]);
export function multiply(a: Mat4, b: Mat4): Mat4 {
  const o = new Float32Array(16);
  for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) {
    o[c * 4 + r] = a[r] * b[c * 4] + a[4 + r] * b[c * 4 + 1] + a[8 + r] * b[c * 4 + 2] + a[12 + r] * b[c * 4 + 3];
  }
  return o;
}
export const translate = (x: number, y: number, z: number): Mat4 => { const m = identity(); m[12] = x; m[13] = y; m[14] = z; return m; };
export const scale = (x: number, y = x, z = x): Mat4 => { const m = identity(); m[0] = x; m[5] = y; m[10] = z; return m; };
export function rotate(axis: 'x' | 'y' | 'z', a: number): Mat4 {
  const m = identity(), c = Math.cos(a), s = Math.sin(a);
  const [i, j] = axis === 'x' ? [1, 2] : axis === 'y' ? [2, 0] : [0, 1];
  m[i * 4 + i] = c; m[i * 4 + j] = s; m[j * 4 + i] = -s; m[j * 4 + j] = c;
  return m;
}
export const chain = (...ms: Mat4[]): Mat4 => ms.reduce(multiply);
export function perspective(fov: number, aspect: number, near: number, far: number): Mat4 {
  const f = 1 / Math.tan(fov / 2), m = new Float32Array(16);
  m[0] = f / aspect; m[5] = f; m[10] = (far + near) / (near - far); m[11] = -1; m[14] = (2 * far * near) / (near - far);
  return m;
}
export function ortho(w: number, h: number, near: number, far: number): Mat4 {
  const m = identity(); m[0] = 1 / w; m[5] = 1 / h; m[10] = -2 / (far - near); m[14] = -(far + near) / (far - near); return m;
}
export const sub = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const cross = (a: Vec3, b: Vec3): Vec3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const dot = (a: Vec3, b: Vec3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const normalize = (a: Vec3): Vec3 => { const l = Math.hypot(...a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
export function lookAt(eye: Vec3, at: Vec3, up: Vec3 = [0, 1, 0]): Mat4 {
  const f = normalize(sub(eye, at)), r = normalize(cross(up, f)), u = cross(f, r);
  return new Float32Array([r[0], u[0], f[0], 0, r[1], u[1], f[1], 0, r[2], u[2], f[2], 0, -dot(r, eye), -dot(u, eye), -dot(f, eye), 1]);
}
export const rgb = (hex: string): Vec3 => [1, 3, 5].map((i) => (parseInt(hex.slice(i, i + 2), 16) / 255) ** 2.2) as Vec3;

export const STRIDE = 11;
/** ผิววัสดุที่คำนวณลวดลายใน shader */
const FINISH = { wood: 1, marble: 2, metal: 3, jade: 4 };
/** TINT = รับสีผู้เล่นตอนวาด, GLOW = เปล่งแสงเอง */
export interface Paint { color: string; tint?: boolean; gloss?: number; glow?: boolean; finish?: keyof typeof FINISH }

export class Geo {
  vertices: number[] = [];
  indices: number[] = [];
  private m = identity();
  private stack: Mat4[] = [];

  at(...ms: Mat4[]) { this.stack.push(this.m); this.m = chain(this.m, ...ms); return this; }
  end() { this.m = this.stack.pop()!; return this; }

  private vertex(p: Vec3, n: Vec3, color: Vec3, paint: Paint) {
    const m = this.m;
    const at = (i: number) => m[i] * p[0] + m[4 + i] * p[1] + m[8 + i] * p[2] + m[12 + i];
    // ทุกการย่อขยายไม่เท่ากันแก้ normal ด้วย cofactor
    const c0: Vec3 = [m[0], m[1], m[2]], c1: Vec3 = [m[4], m[5], m[6]], c2: Vec3 = [m[8], m[9], m[10]];
    const a = cross(c1, c2), b = cross(c2, c0), c = cross(c0, c1);
    const nn = normalize([a[0] * n[0] + b[0] * n[1] + c[0] * n[2], a[1] * n[0] + b[1] * n[1] + c[1] * n[2], a[2] * n[0] + b[2] * n[1] + c[2] * n[2]]);
    this.vertices.push(at(0), at(1), at(2), ...nn, ...color, paint.tint ? 1 : 0, paint.glow ? 2 : (paint.gloss ?? 0.35) + (paint.finish ? FINISH[paint.finish] * 10 : 0));
    return this.vertices.length / STRIDE - 1;
  }

  private grid(nu: number, nv: number, paint: Paint, f: (u: number, v: number) => { p: Vec3; n: Vec3 }) {
    const color = rgb(paint.color), base = this.vertices.length / STRIDE;
    for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) { const { p, n } = f(i, j); this.vertex(p, n, color, paint); }
    for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) {
      const a = base + j * (nu + 1) + i, b = a + nu + 1;
      this.indices.push(a, a + 1, b, b, a + 1, b + 1);
    }
    return this;
  }

  /** ผิวอิสระจากสมการ คำนวณทิศผิวให้เอง โดย inside คือจุดที่อยู่ด้านในของผิว ณ ตำแหน่งนั้น */
  surface(nu: number, nv: number, paint: Paint, f: (u: number, v: number) => Vec3, inside: (u: number, v: number, p: Vec3) => Vec3 = (_u, _v, p) => [0, p[1], 0]) {
    const e = 1e-3;
    return this.grid(nu, nv, paint, (i, j) => {
      const u = i / nu, v = j / nv, p = f(u, v), u0 = Math.max(0, u - e), u1 = Math.min(1, u + e), v0 = Math.max(0, v - e), v1 = Math.min(1, v + e);
      const n = normalize(cross(sub(f(u1, v), f(u0, v)), sub(f(u, v1), f(u, v0))));
      return { p, n: dot(n, sub(p, inside(u, v, p))) < 0 ? [-n[0], -n[1], -n[2]] : n };
    });
  }
  /** ท่อตามเส้นทาง รัศมีเปลี่ยนได้ตลอดเส้น */
  tube(path: (t: number) => Vec3, radius: (t: number) => number, paint: Paint, along = 40, around = 10) {
    const frame = (t: number) => {
      const a = path(Math.max(0, t - 0.004)), b = path(Math.min(1, t + 0.004)), d = normalize(sub(b, a));
      const s = normalize(cross(Math.abs(d[1]) > 0.96 ? [1, 0, 0] : [0, 1, 0], d));
      return { c: path(t), s, u: cross(d, s) };
    };
    return this.surface(around, along, paint, (u, v) => {
      const { c, s, u: up } = frame(v), a = u * Math.PI * 2, r = radius(v);
      return [0, 1, 2].map((k) => c[k] + (s[k] * Math.cos(a) + up[k] * Math.sin(a)) * r) as Vec3;
    }, (_u, v) => path(v));
  }
  /** แผ่นหนาตามเส้นรอบรูปในระนาบ xy จุดแรกต้องมองเห็นทุกจุด */
  prism(points: [number, number][], depth: number, paint: Paint) {
    const color = rgb(paint.color), area = points.reduce((s, [x, y], i) => { const [a, b] = points[(i + 1) % points.length]; return s + x * b - a * y; }, 0) > 0 ? 1 : -1;
    for (const z of [depth / 2, -depth / 2]) {
      const b = points.map(([x, y]) => this.vertex([x, y, z], [0, 0, Math.sign(z)], color, paint));
      for (let i = 1; i < b.length - 1; i++) this.indices.push(b[0], b[i], b[i + 1]);
    }
    points.forEach(([x, y], i) => {
      const [a, b] = points[(i + 1) % points.length], n = normalize([(b - y) * area, (x - a) * area, 0]);
      const q = [this.vertex([x, y, depth / 2], n, color, paint), this.vertex([x, y, -depth / 2], n, color, paint), this.vertex([a, b, depth / 2], n, color, paint), this.vertex([a, b, -depth / 2], n, color, paint)];
      this.indices.push(q[0], q[1], q[2], q[2], q[1], q[3]);
    });
    return this;
  }
  /** หมุนเส้นรอบแกน y โดย profile คือ [รัศมี, ความสูง] จากล่างขึ้นบน */
  lathe(profile: [number, number][], paint: Paint, segments = 20) {
    const normals = profile.map((_, i) => {
      const a = profile[Math.max(0, i - 1)], b = profile[Math.min(profile.length - 1, i + 1)];
      const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
      return [(b[1] - a[1]) / l, -(b[0] - a[0]) / l];
    });
    return this.grid(segments, profile.length - 1, paint, (i, j) => {
      const a = -(i / segments) * Math.PI * 2, c = Math.cos(a), s = Math.sin(a), [r, y] = profile[j], [nr, ny] = normals[j];
      return { p: [r * c, y, r * s], n: [nr * c, ny, nr * s] };
    });
  }
  sphere(r: number, paint: Paint, segments = 18) {
    const rings = Math.max(6, segments >> 1);
    return this.lathe(Array.from({ length: rings + 1 }, (_, i) => { const a = (i / rings - 0.5) * Math.PI; return [Math.cos(a) * r, Math.sin(a) * r]; }), paint, segments);
  }
  cylinder(r: number, h: number, paint: Paint, bevel = r * 0.12, segments = 20) {
    const b = Math.min(bevel, h / 2);
    return this.lathe([[0, 0], [r - b, 0], [r - b, 0], [r - b * 0.3, b * 0.3], [r, b], [r, b], [r, h - b], [r, h - b], [r - b * 0.3, h - b * 0.3], [r - b, h], [r - b, h], [0, h]], paint, segments);
  }
  cone(r: number, h: number, paint: Paint, segments = 16) { return this.lathe([[0, 0], [r, 0], [r, 0], [0, h]], paint, segments); }
  torus(R: number, r: number, paint: Paint, segments = 24) {
    return this.grid(segments, 10, paint, (i, j) => {
      const a = -(i / segments) * Math.PI * 2, b = (j / 10) * Math.PI * 2, n: Vec3 = [Math.cos(b) * Math.cos(a), Math.sin(b), Math.cos(b) * Math.sin(a)];
      return { p: [Math.cos(a) * R + n[0] * r, n[1] * r, Math.sin(a) * R + n[2] * r], n };
    });
  }
  /** กล่องขอบมน ขนาดเต็ม w × h × d จุดกลางอยู่ที่ศูนย์ */
  box(w: number, h: number, d: number, paint: Paint, bevel = Math.min(w, h, d) * 0.18, steps = 2) {
    const half: Vec3 = [w / 2, h / 2, d / 2], b = Math.min(bevel, ...half);
    const cuts = (e: number) => [...Array.from({ length: steps + 1 }, (_, i) => -e + (b * i) / steps), ...Array.from({ length: steps + 1 }, (_, i) => e - b + (b * i) / steps)];
    for (const [x, y, z] of [[0, 1, 2], [1, 2, 0], [2, 0, 1]]) for (const side of [1, -1]) {
      const us = cuts(half[x]), vs = cuts(half[y]);
      if (side < 0) us.reverse();
      this.grid(us.length - 1, vs.length - 1, paint, (i, j) => {
        const p: Vec3 = [0, 0, 0];
        p[x] = us[i]; p[y] = vs[j]; p[z] = half[z] * side;
        const inner = p.map((v, k) => Math.max(b - half[k], Math.min(half[k] - b, v))) as Vec3;
        const n = normalize(sub(p, inner));
        return { p: [inner[0] + n[0] * b, inner[1] + n[1] * b, inner[2] + n[2] * b], n };
      });
    }
    return this;
  }
  /** รูปหลายเหลี่ยมแบนหงายขึ้น จุดเรียงตามเข็มหรือทวนเข็มก็ได้ (ต้องเห็นได้จากจุดแรก) */
  flat(points: [number, number][], y: number, paint: Paint) {
    const color = rgb(paint.color), base = points.map(([x, z]) => this.vertex([x, y, z], [0, 1, 0], color, paint));
    const area = points.reduce((s, [x, z], i) => { const [a, b] = points[(i + 1) % points.length]; return s + x * b - a * z; }, 0);
    for (let i = 1; i < base.length - 1; i++) this.indices.push(base[0], ...(area > 0 ? [base[i + 1], base[i]] : [base[i], base[i + 1]]));
    return this;
  }
  /** แผ่นแสงฟุ้ง สว่างตรงกลางแล้วจางเป็นดำที่ขอบ ใช้กับการวาดแบบบวกแสง */
  halo(paint: Paint = { color: '#FFFFFF', tint: true, glow: true }) {
    const base = this.vertices.length / STRIDE, rings = [[0, 1], [0.12, 0.62], [0.3, 0.24], [0.6, 0.06], [1, 0]], n = 20;
    for (const [r, k] of rings) for (let i = 0; i < n; i++) { const a = (i / n) * Math.PI * 2; this.vertex([Math.cos(a) * r, Math.sin(a) * r, 0], [0, 0, 1], [k, k, k], paint); }
    for (let j = 0; j < rings.length - 1; j++) for (let i = 0; i < n; i++) {
      const a = base + j * n + i, b = base + j * n + ((i + 1) % n);
      this.indices.push(a, b, a + n, b, b + n, a + n);
    }
    return this;
  }
  star(R: number, y: number, paint: Paint) {
    const pt = (i: number): [number, number] => { const a = (i / 10) * Math.PI * 2 - Math.PI / 2, r = i % 2 ? R * 0.45 : R; return [Math.cos(a) * r, Math.sin(a) * r]; };
    for (let i = 0; i < 10; i++) this.flat([[0, 0], pt(i), pt(i + 1)], y, paint);
    return this;
  }
}
