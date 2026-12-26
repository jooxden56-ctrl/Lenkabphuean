// เรนเดอร์ภาพตัวละครและภาพประจำเกมของ Lenkabphuean ด้วย ray marching บน signed distance field
// g++ -Ofast -march=native -fopenmp render.cpp -o render && ./render <ฉาก> <กว้าง> <สูง> <aa> <ไฟล์.ppm>
#include <cmath>
#include <cstdio>
#include <cstdlib>
#include <cstring>
#include <string>
#include <vector>
#include <algorithm>
using namespace std;
typedef float F;
struct V { F x, y, z; V(F a = 0) : x(a), y(a), z(a) {} V(F a, F b, F c) : x(a), y(b), z(c) {} };
inline V operator+(V a, V b) { return {a.x + b.x, a.y + b.y, a.z + b.z}; }
inline V operator-(V a, V b) { return {a.x - b.x, a.y - b.y, a.z - b.z}; }
inline V operator*(V a, V b) { return {a.x * b.x, a.y * b.y, a.z * b.z}; }
inline V operator/(V a, V b) { return {a.x / b.x, a.y / b.y, a.z / b.z}; }
inline F dot(V a, V b) { return a.x * b.x + a.y * b.y + a.z * b.z; }
inline F len(V a) { return sqrtf(dot(a, a)); }
inline V norm(V a) { return a * (1 / len(a)); }
inline V cross(V a, V b) { return {a.y * b.z - a.z * b.y, a.z * b.x - a.x * b.z, a.x * b.y - a.y * b.x}; }
inline F cl(F x, F a = 0, F b = 1) { return x < a ? a : x > b ? b : x; }
inline F mixf(F a, F b, F t) { return a + (b - a) * t; }
inline V mix(V a, V b, F t) { return a + (b - a) * t; }
inline F ss(F a, F b, F x) { F t = cl((x - a) / (b - a)); return t * t * (3 - 2 * t); }
V hex(int h) { auto f = [](int c) { return powf(c / 255.f, 2.2f); }; return {f(h >> 16 & 255), f(h >> 8 & 255), f(h & 255)}; }
inline V rx(V p, F a) { F c = cosf(a), s = sinf(a); return {p.x, c * p.y - s * p.z, s * p.y + c * p.z}; }
inline V ry(V p, F a) { F c = cosf(a), s = sinf(a); return {c * p.x + s * p.z, p.y, -s * p.x + c * p.z}; }
inline V rz(V p, F a) { F c = cosf(a), s = sinf(a); return {c * p.x - s * p.y, s * p.x + c * p.y, p.z}; }
inline F smin(F a, F b, F k) { F h = max(k - fabsf(a - b), 0.f) / k; return min(a, b) - h * h * k * .25f; }
inline F smax(F a, F b, F k) { return -smin(-a, -b, k); }

inline F sph(V p, F r) { return len(p) - r; }
inline F ell(V p, V r) { F k0 = len(p / r), k1 = len(p / (r * r)); return k1 < 1e-6f ? -min(r.x, min(r.y, r.z)) : k0 * (k0 - 1) / k1; }
inline F box(V p, V b, F r) { V q = {fabsf(p.x) - b.x + r, fabsf(p.y) - b.y + r, fabsf(p.z) - b.z + r}; return len({max(q.x, 0.f), max(q.y, 0.f), max(q.z, 0.f)}) + min(max(q.x, max(q.y, q.z)), 0.f) - r; }
// กรวยหัวมน
inline F rc(V p, V a, V b, F r1, F r2) { V pa = p - a, ba = b - a; F h = cl(dot(pa, ba) / dot(ba, ba)); return len(pa - ba * h) - mixf(r1, r2, h); }
inline F cyl(V p, F r, F h, F e) { F dx = sqrtf(p.x * p.x + p.z * p.z) - r + e, dy = fabsf(p.y) - h + e; return min(max(dx, dy), 0.f) + sqrtf(max(dx, 0.f) * max(dx, 0.f) + max(dy, 0.f) * max(dy, 0.f)) - e; }
inline F torus(V p, F R, F r) { F q = sqrtf(p.x * p.x + p.y * p.y) - R; return sqrtf(q * q + p.z * p.z) - r; }

enum Mat { SKIN = 1, FACE, HAIR, CLOTH, CLOTH2, WHITE, DARK, GOLD, RED, GREEN, BLUE, YELLOW, PURPLE, PINK, CYAN, GRASS, LEAF, TRUNK, BOARD, CAT, CATFACE, ORB, ROAD, STONE, FLAG, GLASS, ORANGE, DICE, ROOF, FLOORC };
struct Best { F d; int m; V lp; int who; };
static thread_local Best B;
inline void U(F d, int m, V lp = V(0), int who = 0) { if (d < B.d) { B.d = d; B.m = m; B.lp = lp; B.who = who; } }

struct Person { V hair, cloth, cloth2, eye; int style; int mouth; bool wink, glasses, cap, band; };
static Person P[4] = {
  {hex(0x6B351B), hex(0x2B57E8), hex(0xF4F7FF), hex(0x6A3A1E), 0, 1, false, false, false, false},
  {hex(0x7A3B22), hex(0xFFB01F), hex(0xFFF3D6), hex(0x7A3F1C), 1, 1, true, false, true, false},
  {hex(0x22233F), hex(0x17A673), hex(0xF4F7FF), hex(0x2E3A66), 2, 0, false, true, false, false},
  {hex(0xA4502A), hex(0xE94F9B), hex(0xFFE3F0), hex(0x5A3A7E), 3, 0, false, false, false, true},
};

// หัวรัศมีราว 1 หน่วย หันไปทาง +z
void head(V p, int w) {
  const Person &c = P[w];
  F bound = len(p - V(0, -.1f, 0)) - 2.0f;
  if (bound > .6f) { if (bound < B.d) { B.d = bound; B.m = 0; } return; }
  F h = ell(p, {.96f, .93f, .9f});
  h = smin(h, ell(p - V(0, -.42f, .14f), {.7f, .55f, .68f}), .25f);
  V q = {fabsf(p.x), p.y, p.z};
  h = smin(h, sph(p - V(0, -.17f, .93f), .075f), .06f);
  U(h, FACE, p, w);
  F ear = ell(q - V(.97f, -.1f, -.02f), {.15f, .22f, .13f});
  U(ear, SKIN, p, w);

  F shell = ell(p - V(0, .1f, -.1f), {1.09f, 1.06f, 1.04f});
  F cut = ell(p - V(0, -.42f, 1.05f), {.93f, .95f, 1.15f});
  F hr = smax(shell, -cut, .1f);
  F low = c.style == 1 || c.style == 3 ? -1.1f : -.5f;
  hr = smax(hr, low - p.y, .15f);
  if (c.style == 0) {
    const F t[7][6] = {{-.55f, .82f, .5f, -.82f, .28f, .62f}, {-.25f, .95f, .55f, -.52f, .34f, .9f}, {.05f, .98f, .55f, -.12f, .42f, 1.f}, {.3f, .95f, .55f, .3f, .36f, .97f}, {.55f, .82f, .5f, .7f, .3f, .76f}, {.0f, 1.f, .1f, .28f, 1.42f, .15f}, {-.3f, 1.f, 0, -.42f, 1.33f, .1f}};
    for (auto &a : t) hr = smin(hr, rc(p, {a[0], a[1], a[2]}, {a[3], a[4], a[5]}, .27f, .05f), .09f);
    hr = smin(hr, rc(p, {.6f, .8f, -.2f}, {.98f, 1.05f, -.2f}, .26f, .05f), .1f);
    hr = smin(hr, rc(p, {-.6f, .8f, -.2f}, {-1.02f, .98f, -.2f}, .26f, .05f), .1f);
    hr = smin(hr, rc(q, {.88f, .35f, .3f}, {.9f, -.28f, .38f}, .16f, .04f), .08f);
  } else if (c.style == 2) {
    const F t[5][6] = {{-.35f, .95f, .5f, -.85f, .38f, .6f}, {-.3f, .97f, .55f, -.45f, .4f, .92f}, {-.2f, .97f, .58f, .1f, .45f, 1.f}, {.05f, .97f, .55f, .55f, .42f, .88f}, {.3f, .92f, .5f, .88f, .35f, .55f}};
    for (auto &a : t) hr = smin(hr, rc(p, {a[0], a[1], a[2]}, {a[3], a[4], a[5]}, .25f, .08f), .16f);
    hr = smin(hr, rc(q, {.92f, .3f, .22f}, {.93f, -.22f, .3f}, .13f, .05f), .08f);
  } else {
    hr = smin(hr, ell(p - V(0, -.55f, -.5f), {.98f, 1.0f, .52f}), .2f);
    hr = smin(hr, rc(q, {.86f, .35f, .3f}, {1.0f, -.45f, .32f}, .2f, .19f), .1f);
    hr = smin(hr, rc(q, {1.0f, -.45f, .32f}, {.86f, -1.15f, .4f}, .19f, .06f), .06f);
    const F t[5][6] = {{-.2f, .92f, .6f, -.8f, .3f, .66f}, {-.15f, .92f, .62f, -.42f, .36f, .94f}, {.0f, .92f, .62f, .0f, .42f, 1.02f}, {.15f, .92f, .62f, .42f, .36f, .94f}, {.2f, .92f, .6f, .8f, .3f, .66f}};
    for (auto &a : t) hr = smin(hr, rc(p, {a[0], a[1], a[2]}, {a[3], a[4], a[5]}, .24f, .07f), .1f);
  }
  if (c.cap) hr = smax(hr, p.y - .42f - .1f * p.z, .05f);
  U(hr, HAIR, p, w);
  if (c.cap) {
    V k = rx(p - V(0, .3f, -.08f), .12f);
    F dome = ell(k, {1.2f, 1.02f, 1.17f}); dome = smax(dome, .1f - k.y, .05f);
    U(dome, WHITE, k, 77);
    V br = rx(k - V(0, .13f, 1.12f), .14f);
    F brim = smax(ell(br, {.86f, .4f, .74f}), fabsf(br.y + br.x * br.x * .16f) - .035f, .05f);
    U(brim, CLOTH, p, 99);
    U(sph(k - V(0, 1.03f, 0), .09f), CLOTH, p, 99);
  }
  if (c.band) {
    V k = rx(p - V(0, .1f, -.02f), .35f);
    F band = fabsf(ell(k, {1.13f, 1.12f, 1.12f})) - .05f; band = smax(band, fabsf(k.z) - .11f, .04f); band = smax(band, -k.y - .1f, .02f);
    U(band, YELLOW);
    V bw = p - V(.72f, .98f, .12f);
    U(smin(ell(rz(bw - V(.17f, .06f, 0), .5f), {.2f, .13f, .1f}), ell(rz(bw + V(.17f, .06f, 0), .5f), {.2f, .13f, .1f}), .03f), YELLOW);
    U(sph(bw, .09f), ORANGE);
  }
  if (c.glasses) {
    V g = q - V(.36f, .0f, .9f); g = ry(g, .3f);
    U(torus(g, .28f, .035f), DARK);
    U(rc(q, {.0f, .03f, .98f}, {.1f, .02f, .97f}, .03f, .03f), DARK);
    U(rc(q, {.62f, .05f, .78f}, {.98f, .0f, .05f}, .03f, .03f), DARK);
  }
}

void pad(V p) { // จอยเกม
  F bound = len(p) - 1.1f; if (bound > .5f) { if (bound < B.d) { B.d = bound; B.m = 0; } return; }
  V q = {fabsf(p.x), p.y, p.z};
  F d = box(p, {.52f, .26f, .12f}, .11f);
  d = smin(d, rc(q, {.46f, .05f, 0}, {.62f, -.36f, .02f}, .23f, .14f), .1f);
  U(d, DARK, p, 1);
  U(sph(p - V(.42f, .17f, .16f), .05f), YELLOW); U(sph(p - V(.42f, -.01f, .16f), .05f), GREEN);
  U(sph(p - V(.33f, .08f, .16f), .05f), BLUE); U(sph(p - V(.51f, .08f, .16f), .05f), RED);
  U(cyl(rx(p - V(-.42f, .1f, .17f), 1.57f), .1f, .05f, .03f), STONE);
  U(cyl(rx(p - V(.17f, -.1f, .15f), 1.57f), .085f, .05f, .03f), STONE);
}
void hand(V p, V c, int w) { F d = sph(p - c, .2f); d = smin(d, sph(p - c - V(.0f, .11f, .1f), .1f), .08f); U(d, SKIN, p, w); }

void body(V p, int w, int pose) {
  F bound = len(p - V(0, -2.f, .3f)) - 2.4f; if (bound > .5f) { if (bound < B.d) { B.d = bound; B.m = 0; } return; }
  F t = rc(p, {0, -1.45f, -.02f}, {0, -2.9f, 0}, .56f, .8f);
  U(rc(p, {0, -.7f, 0}, {0, -1.3f, 0}, .3f, .3f), SKIN, p, w);
  V n = rx(p - V(0, -1.08f, -.02f), 1.35f);
  F hood = torus(n, .5f, .17f); hood = smin(hood, ell(p - V(0, -1.2f, -.5f), {.62f, .35f, .3f}), .15f);
  t = smin(t, hood, .08f);
  F a1, a2;
  if (pose == 0) { // ชูกำปั้น + ถือจอย
    a1 = min(rc(p, {-.55f, -1.55f, 0}, {-1.35f, -1.75f, .35f}, .3f, .27f), rc(p, {-1.35f, -1.75f, .35f}, {-1.62f, -.85f, .75f}, .27f, .25f));
    a2 = min(rc(p, {.55f, -1.55f, 0}, {1.05f, -2.25f, .5f}, .3f, .27f), rc(p, {1.05f, -2.25f, .5f}, {.62f, -2.05f, 1.2f}, .27f, .24f));
    V f = p - V(-1.68f, -.55f, .85f);
    F h = ell(f, {.28f, .27f, .26f});
    for (int i = 0; i < 4; i++) h = smin(h, ell(f - V(-.18f + i * .12f, .03f, .22f), {.075f, .14f, .1f}), .03f);
    h = smin(h, rc(f, {.22f, -.08f, .16f}, {.02f, -.1f, .32f}, .08f, .07f), .03f);
    U(h, SKIN, p, w);
    U(torus(rx(p - V(-1.645f, -.76f, .8f), 1.35f), .2f, .08f), CLOTH2, p, w);
    pad(rz(rx(p - V(.15f, -1.95f, 1.38f), -.35f), -.1f)); hand(p, {.66f, -2.02f, 1.36f}, w);
  } else {
    a1 = min(rc(p, {-.52f, -1.55f, 0}, {-1.0f, -2.2f, .45f}, .29f, .26f), rc(p, {-1.0f, -2.2f, .45f}, {-.52f, -1.95f, 1.15f}, .26f, .23f));
    a2 = min(rc(p, {.52f, -1.55f, 0}, {1.0f, -2.2f, .45f}, .29f, .26f), rc(p, {1.0f, -2.2f, .45f}, {.52f, -1.95f, 1.15f}, .26f, .23f));
    pad(rx(p - V(0, -1.86f, 1.38f), -.35f)); hand(p, {-.58f, -1.95f, 1.32f}, w); hand(p, {.58f, -1.95f, 1.32f}, w);
  }
  t = smin(t, min(a1, a2), .1f);
  U(t, CLOTH, p, w);
  V q = {fabsf(p.x), p.y, p.z};
  U(rc(q, {.17f, -1.32f, .56f}, {.19f, -1.72f, .69f}, .035f, .035f), CLOTH2, p, w); U(sph(q - V(.19f, -1.75f, .7f), .06f), CLOTH2, p, w);
}

void cat(V p) {
  F bound = len(p - V(0, -.6f, 0)) - 2.2f; if (bound > .5f) { if (bound < B.d) { B.d = bound; B.m = 0; } return; }
  V q = {fabsf(p.x), p.y, p.z};
  F h = ell(p, {1.02f, .84f, .82f}); h = smin(h, ell(q - V(.3f, -.28f, .6f), {.33f, .25f, .26f}), .15f);
  F e = rc(q, {.58f, .55f, 0}, {.78f, 1.08f, 0}, .34f, .07f); h = smin(h, e, .08f);
  U(h, CATFACE, p);
  U(rc(q, {.6f, .62f, .2f}, {.74f, .94f, .1f}, .17f, .04f), PINK);
  U(ell(p - V(0, -.16f, .87f), {.1f, .07f, .07f}), PINK);
  F b = rc(p, {0, -1.1f, -.1f}, {0, -2.0f, -.1f}, .62f, .85f); b = smin(b, rc(q, {.45f, -1.2f, .4f}, {.35f, -2.2f, .8f}, .25f, .23f), .15f);
  U(b, CAT, p);
  U(torus(rx(p - V(0, -.82f, 0), 1.57f), .6f, .09f), BLUE); U(sph(p - V(0, -.98f, .66f), .15f), GOLD);
  F tl = rc(p, {.7f, -2.2f, -.4f}, {1.45f, -1.5f, -.5f}, .2f, .2f); tl = smin(tl, rc(p, {1.45f, -1.5f, -.5f}, {1.4f, -.7f, -.4f}, .2f, .15f), .1f); U(tl, CAT, V(0, .1f, -1));
}
void crown(V p, F s) {
  p = p * (1 / s); F bound = len(p) - 1.6f; if (bound > .5f) { bound *= s; if (bound < B.d) { B.d = bound; B.m = 0; } return; }
  F a = atan2f(p.z, p.x), k = 6.28318f / 5; F sa = a - k * floorf(a / k) - k / 2; F r = sqrtf(p.x * p.x + p.z * p.z);
  F top = .15f + .62f * (1 - fabsf(sa) / (k / 2)) ; F wall = fabsf(r - .8f - p.y * .12f) - .08f;
  F d = smax(wall, max((p.y - top) * .62f, -.5f - p.y), .06f); U(d * s * .8f, GOLD);
  V t = {cosf(sa) * r, p.y, sinf(sa) * r}; U(sph(t - V(.92f, .8f, 0), .12f) * s, RED); U(sph(t - V(.88f, -.2f, 0), .12f) * s, BLUE);
}
void gem(V p, F s, int m) { V q = {fabsf(p.x), fabsf(p.y), fabsf(p.z)}; F d = max((q.x + q.y * .7f + q.z - s) * .56f, (q.x * 1.2f + q.z * .5f + q.y * .45f - s) * .7f); U(d - .04f, m, p); }
void dice(V p, F s) { U(box(p, V(s), s * .24f), DICE, p * (1 / s)); }
void pawn(V p, int m, F s = 1) {
  p = p * (1 / s); F bound = len(p - V(0, .7f, 0)) - 1.3f; if (bound > .4f) { bound *= s; if (bound < B.d) { B.d = bound; B.m = 0; } return; }
  F r = sqrtf(p.x * p.x + p.z * p.z);
  F d = cyl(p - V(0, .12f, 0), .62f, .13f, .1f); d = smin(d, rc(p, {0, .2f, 0}, {0, 1.0f, 0}, .46f, .17f), .12f);
  d = smin(d, cyl(p - V(0, 1.02f, 0), .32f, .06f, .05f), .04f); d = smin(d, sph(p - V(0, 1.42f, 0), .4f), .05f); (void)r;
  U(d * s, m);
}
void tree(V p, F s) { p = p * (1 / s); F b = len(p - V(0, 1, 0)) - 1.7f; if (b > .5f) { b *= s; if (b < B.d) { B.d = b; B.m = 0; } return; }
  U(rc(p, {0, -.3f, 0}, {0, .8f, 0}, .2f, .15f) * s, TRUNK);
  F d = sph(p - V(0, 1.4f, 0), .75f); d = smin(d, sph(p - V(.55f, 1.05f, .1f), .5f), .15f); d = smin(d, sph(p - V(-.5f, 1.0f, .1f), .52f), .15f); U(d * s, LEAF, p); }
void castle(V p) {
  F bound = len(p - V(0, 2, 0)) - 4.6f; if (bound > .6f) { if (bound < B.d) { B.d = bound; B.m = 0; } return; }
  auto tower = [&](F x, F z, F r, F h) { V q = p - V(x, h / 2, z); U(cyl(q, r, h / 2, .05f), STONE, q); U(cyl(q - V(0, h / 2, 0), r * 1.16f, .12f, .05f), STONE); V c = p - V(x, h + .1f, z); F a = sqrtf(c.x * c.x + c.z * c.z); F k = r * 2.4f; F cone = max((a - r * 1.25f * (1 - c.y / k)) * .88f, -c.y); U(cone - .02f, ROOF); U(sph(c - V(0, k + .03f, 0), .09f), GOLD); };
  tower(0, 0, .8f, 3.6f); tower(-1.5f, .3f, .55f, 2.5f); tower(1.5f, .3f, .55f, 2.7f); tower(-2.6f, .6f, .45f, 1.7f); tower(2.6f, .6f, .45f, 1.8f);
  U(box(p - V(0, .7f, .5f), {2.6f, .75f, .35f}, .05f), STONE, p); U(ell(p - V(0, .4f, .86f), {.42f, .75f, .1f}), PURPLE);
}
void kart(V p, int m, int w) {
  F bound = len(p - V(0, .8f, 0)) - 3.1f; if (bound > .5f) { if (bound < B.d) { B.d = bound; B.m = 0; } return; }
  V q = {fabsf(p.x), p.y, p.z};
  F b = box(p - V(0, .5f, .1f), {.75f, .25f, 1.5f}, .2f); b = smin(b, box(rx(p - V(0, .62f, 1.35f), .18f), {.62f, .2f, .7f}, .18f), .15f); b = smin(b, box(q - V(.85f, .5f, -.2f), {.28f, .24f, .62f}, .16f), .1f);
  b = smax(b, -box(p - V(0, 1.0f, -.35f), {.52f, .5f, .55f}, .2f), .08f); U(b, m, p);
  U(box(p - V(0, .9f, -1.05f), {.5f, .5f, .14f}, .12f), DARK);
  U(box(p - V(0, 1.25f, -1.62f), {1.05f, .06f, .26f}, .05f), m); U(rc(q, {.6f, .6f, -1.4f}, {.6f, 1.2f, -1.6f}, .06f, .06f), DARK);
  U(box(p - V(0, .38f, 2.02f), {.95f, .1f, .16f}, .08f), WHITE, V(9, -9, 9));
  U(box(p - V(0, .735f, 1.45f), {.17f, .08f, .5f}, .05f), WHITE, V(9, -9, 9));
  for (int i = 0; i < 2; i++) { F z = i ? -1.1f : 1.25f, r = i ? .56f : .46f; V t = q - V(1.12f, r, z); V k = {t.y, t.x, t.z}; U(cyl(k, r, .27f, .1f), DARK, t); U(cyl(k - V(0, .22f, 0), r * .55f, .09f, .04f), STONE); U(sph(t - V(.32f, 0, 0), .1f), GOLD); }
  U(rc(p, {0, .7f, -.45f}, {0, 1.35f, -.45f}, .42f, .3f), m == RED ? BLUE : WHITE, V(9, -9, 9));
  U(min(rc(q, {.35f, 1.25f, -.4f}, {.28f, 1.15f, .3f}, .13f, .11f), sph(q - V(.27f, 1.15f, .38f), .14f)), m == RED ? BLUE : WHITE, V(9, -9, 9));
  U(torus(rx(p - V(0, 1.1f, .42f), .5f), .27f, .05f), DARK);
  V h = (p - V(0, 2.0f, -.4f)) * (1 / .66f); F keep = B.d; (void)keep;
  F he = ell(h, {1.f, 1.f, 1.02f}); F op = ell(h - V(0, -.12f, .95f), {.78f, .5f, .6f}); U(smax(he, -op, .05f) * .66f, m, V(0, 9, 0)); U(ell(h, {.88f, .86f, .86f}) * .66f, FACE, h * V(1.12f, 1.12f, 1.12f), w);
  U(smax(fabsf(ell(h, {1.02f, 1.02f, 1.04f})) - .02f, fabsf(h.x) - .16f, .02f) * .66f, WHITE, V(9, -9, 9));
}

static string scene; static V sunDir = norm({-.5f, .85f, .75f});
void map(V p) {
  B = {1e9f, 0, V(0), 0};
  if (scene == "hero") {
    auto actor = [&](V at, F k, F turn, F tilt, int who) { V g = rz(ry((p - at) * (1 / k), turn), tilt); Best s = B; B.d = 1e9f; if (who < 2) { head(who ? rz(g, -.09f) : g, who); body(g, who, who); } else cat(g); B.d *= k; if (s.d < B.d) B = s; };
    actor({1.9f, .55f, 0}, 1.62f, .2f, .05f, 0); actor({5.25f, -.75f, .9f}, 1.34f, .1f, 0, 1); actor({7.95f, -1.85f, 1.3f}, 1.05f, -.12f, 0, 2);
    crown(rz(rx(p - V(-8.3f, 2.45f, -1), .5f), .3f), .62f); crown(rz(rx(p - V(5.2f, 3.0f, -2), .4f), -.25f), .5f);
    gem(rz(ry(p - V(-8.7f, .75f, -1), .5f), .3f), .62f, CYAN); gem(rz(ry(p - V(-1.2f, 3.2f, -1), .7f), -.4f), .5f, BLUE); gem(rz(ry(p - V(-8.2f, -2.1f, .5f), .3f), .5f), .7f, ORANGE);
    dice(rz(ry(rx(p - V(-1.5f, -2.3f, .5f), .5f), .6f), .2f), .52f);
    castle(p - V(15.5f, -.6f, -15));
    F gr = ell(p - V(9, -8.8f, -13), {13, 8.2f, 7}); gr = smin(gr, ell(p - V(-9, -9.2f, -12), {12, 8.f, 6}), 1.f); gr = smin(gr, ell(p - V(0, -9.6f, -7), {17, 7.2f, 4.5f}), .8f); U(gr, GRASS, p);
    tree(p - V(-6.2f, -2.4f, -6), 1.15f); tree(p - V(-9.4f, -2.7f, -6.5f), 1.5f); tree(p - V(-3.6f, -2.6f, -7), .9f); tree(p - V(10.6f, -2.8f, -5.5f), 1.3f);
  } else if (scene.rfind("av", 0) == 0) {
    int i = scene[2] - '0'; V q = ry(p, -.12f);
    if (i < 4) { head(q, i); body(q, i, 1); }
    else if (i == 4) cat(q + V(0, .1f, 0));
    else { q = q + V(0, .12f, 0); // หุ่นยนต์
      V k = {fabsf(q.x), q.y, q.z}; U(box(q, {1.02f, .82f, .75f}, .34f), CYAN); U(box(q - V(0, 0, .55f), {.8f, .56f, .3f}, .24f), DARK, q, 2); U(cyl(V(k.y, k.x - 1.08f, k.z), .3f, .13f, .06f), YELLOW); U(rc(q, {0, .8f, 0}, {0, 1.2f, 0}, .06f, .05f), STONE); U(sph(q - V(0, 1.3f, 0), .15f), RED); U(rc(q, {0, -.8f, 0}, {0, -1.2f, 0}, .25f, .25f), STONE); U(box(q - V(0, -2.f, 0), {.95f, .85f, .6f}, .3f), CYAN); U(cyl(rx(q - V(0, -1.75f, .6f), 1.57f), .24f, .08f, .04f), YELLOW); U(rc(k, {.95f, -1.55f, 0}, {1.35f, -2.3f, .3f}, .22f, .2f), STONE);
    }
  } else if (scene == "ludo") {
    V b = p; U(box(b - V(0, -.25f, 0), {7.7f, .25f, 7.7f}, .2f), BOARD, b);
    pawn(p - V(-4.5f, 0, -4.5f), RED, 1.35f); pawn(p - V(4.2f, 0, -4.8f), GREEN, 1.35f); pawn(p - V(-4.7f, 0, 4.1f), BLUE, 1.35f); pawn(p - V(4.8f, 0, 4.3f), YELLOW, 1.35f); pawn(p - V(1, 0, 5), RED, 1.15f); pawn(p - V(-5, 0, 0), GREEN, 1.15f);
    dice(rz(ry(rx(p - V(.3f, 2.2f, .3f), .35f), .7f), .3f), 1.15f); crown(p - V(0, 3.9f, -5.6f), 1.5f);
  } else if (scene == "quiz") {
    U(sph(p, 2.5f), ORB, p); V r = rx(rz(p, .35f), 1.25f); U(torus(r, 3.5f, .16f), GOLD); U(torus(rx(rz(p, -.5f), 1.25f), 3.95f, .08f), CYAN);
    V q = p - V(0, .35f, 2.75f); F a = atan2f(q.y - .45f, q.x); V t = q - V(0, .45f, 0); F arc = torus(t, .72f, .25f); bool cutq = a < -1.35f || a > 2.95f; if (cutq) arc = min(sph(t - V(.72f * cosf(-1.35f), .72f * sinf(-1.35f), 0), .25f), sph(t - V(-.72f, .13f, 0), .25f));
    U(smin(arc, rc(q, {.14f, -.27f, 0}, {0, -.72f, 0}, .25f, .24f), .08f), YELLOW); U(sph(q - V(0, -1.35f, 0), .3f), YELLOW);
    gem(rz(p - V(-4.4f, 2.0f, 0), .4f), .75f, PINK); gem(rz(p - V(4.5f, 2.2f, -.5f), -.3f), .65f, CYAN); gem(rz(p - V(-4.3f, -2.1f, .5f), .8f), .6f, GREEN); gem(rz(p - V(4.4f, -1.9f, .5f), .2f), .8f, ORANGE);
  } else if (scene == "xo") {
    for (int l = 0; l < 3; l++) { F y = (l - 1) * 2.7f; U(box(p - V(0, y, 0), {3.3f, .13f, 3.3f}, .12f), l == 1 ? PURPLE : BLUE);
      for (int s = -1; s < 2; s += 2) { U(box(p - V(s * 1.05f, y + .13f, 0), {.05f, .05f, 3.2f}, .03f), GLASS); U(box(p - V(0, y + .13f, s * 1.05f), {3.2f, .05f, .05f}, .03f), GLASS); } }
    auto X = [&](V at) { V q = ry(p - at, .785f); U(smin(box(q, {1.05f, .24f, .24f}, .16f), box(q, {.24f, .24f, 1.05f}, .16f), .1f), PINK); };
    auto O = [&](V at) { V q = p - at; U(torus(V(q.x, q.z, q.y), .66f, .24f), YELLOW); };
    X({-2.1f, -2.3f, 2.1f}); X({0, .42f, 0}); X({2.1f, 3.12f, -2.1f}); O({2.1f, -2.3f, 2.1f}); O({-2.1f, .42f, 2.1f}); O({0, 3.12f, 2.1f}); O({-2.1f, 3.12f, -2.1f}); X({2.1f, .42f, 2.1f}); O({0, -2.3f, 2.1f});
    gem(rz(p - V(-6.2f, 2.8f, -1), .4f), .8f, CYAN); gem(rz(p - V(6.3f, -1.8f, 1), -.3f), .75f, ORANGE); U(sph(p - V(6.6f, 3.6f, -4), 1.3f), CYAN); U(torus(rx(rz(p - V(6.6f, 3.6f, -4), .3f), 1.25f), 2.0f, .14f), GOLD);
  } else if (scene == "racing") {
    U(p.y + 0.f, ROAD, p); kart(ry(p - V(-.2f, .02f, .6f), .75f), RED, 0); kart(ry(p - V(-4.6f, .02f, -5.2f), .8f), BLUE, 1); kart(ry(p - V(3.9f, .02f, -7.4f), .65f), YELLOW, 2);
    V f = rz(p - V(3.1f, 0, -2.2f), -.16f); U(rc(f, {0, 0, 0}, {0, 5.6f, 0}, .09f, .09f), STONE); V k = f - V(1.65f, 4.5f, .22f * sinf(f.x * 2.2f)); U(box(k, {1.6f, 1.05f, .04f}, .03f) * .75f, FLAG, k);
    tree(p - V(-8.5f, 0, -9), 1.7f); tree(p - V(8.5f, 0, -10), 1.9f); tree(p - V(-3, 0, -15), 1.8f); tree(p - V(12, 0, -14), 2.2f); tree(p - V(-13, 0, -14), 2.2f);
  }
}
F dist(V p) { map(p); return B.d; }

V faceColor(V p, const Person &c, F &spec) {
  V skin = hex(0xFFCBA4); V col = skin; if (p.z < .1f) return col;
  F ax = fabsf(p.x); auto E = [](F x, F y, F cx, F cy, F rx_, F ry_) { F a = (x - cx) / rx_, b = (y - cy) / ry_; return sqrtf(a * a + b * b); };
  F bl = E(ax, p.y, .58f, -.27f, .2f, .13f); col = mix(col, hex(0xFF8F86), .6f * (1 - ss(.3f, 1.1f, bl)));
  bool shut = c.wink && p.x > 0; const F ex = .35f, ey = .02f; V ink = hex(0x35180F);
  if (!shut) {
    F e = E(ax, p.y, ex, ey, .195f, .255f); F lash = E(ax, p.y, ex + .012f, ey + .02f, .225f, .28f);
    if (p.y > ey - .06f) col = mix(col, ink, 1 - ss(.97f, 1.03f, lash));
    V eye = hex(0xFFFFFF); F sx = p.x < 0 ? -1 : 1; F ix = p.x - sx * (ex - .025f); F iy = p.y - ey + .005f;
    F ir = sqrtf(ix * ix / (.142f * .142f) + iy * iy / (.195f * .195f));
    V iris = mix(c.eye * 2.2f, c.eye * .35f, ss(-.17f, .14f, iy)); iris = mix(iris, hex(0x120A14), 1 - ss(.45f, .55f, ir)); iris = mix(iris, ink, ss(.86f, .96f, ir));
    eye = mix(eye, iris, 1 - ss(.98f, 1.03f, ir));
    F h1 = E(ix, iy, -.048f, .085f, .052f, .062f), h2 = E(ix, iy, .055f, -.085f, .028f, .032f); eye = mix(eye, V(1.6f), 1 - ss(.9f, 1.1f, h1)); eye = mix(eye, V(1.3f), 1 - ss(.9f, 1.1f, h2));
    col = mix(col, eye, 1 - ss(.97f, 1.03f, e)); if (e < 1) spec = .9f;
  } else { F y = p.y - (ey - .05f + .13f * (1 - (ax - ex) * (ax - ex) / .045f)); F k = max(fabsf(y) / .035f, (fabsf(ax - ex) - .2f) / .03f); col = mix(col, ink, 1 - ss(.8f, 1.15f, k)); }
  { F u = (ax - ex) / .21f; F y = p.y - (.4f + .05f * (1 - u * u)) + .03f * u; F th = .042f * (1 - .45f * u * u); F k = max(fabsf(y) / th, fabsf(u)); col = mix(col, c.hair * .55f, 1 - ss(.85f, 1.15f, k)); }
  if (c.mouth == 1) {
    F y = p.y + .37f, w = .3f, hh = .3f; F top = .035f * (p.x * p.x) / (w * w); F m = sqrtf(p.x * p.x / (w * w) + y * y / (hh * hh)); F in = max(m, 1 + (y - top) / .06f);
    V mc = hex(0x7A1722); F tg = E(p.x, y, 0, -.27f, .2f, .14f); mc = mix(mc, hex(0xFF7A80), 1 - ss(.9f, 1.05f, tg)); if (y > -.075f) mc = hex(0xFFFFFF);
    col = mix(col, ink * 1.4f, 1 - ss(1.05f, 1.12f, in)); col = mix(col, mc, 1 - ss(.94f, 1.f, in));
  } else { F y = p.y + .45f - .3f * p.x * p.x / .3f * .8f; F k = max(fabsf(y) / .027f, (ax - .23f) / .03f); col = mix(col, hex(0x8A2E22), 1 - ss(.8f, 1.2f, k)); }
  return col;
}
V boardColor(V p) {
  F x = p.x, z = p.z; int cx = (int)floorf(x + 7.5f), cz = (int)floorf(z + 7.5f); V R = hex(0xF23B3B), G = hex(0x1FB455), Bl = hex(0x2C7BF2), Y = hex(0xFFC21A), W = hex(0xF9FAFF);
  if (fabsf(x) > 7.5f || fabsf(z) > 7.5f) return W; V c = W; bool l = cx < 6, r = cx > 8, u = cz < 6, d = cz > 8;
  auto yard = [&](V k, F ox, F oz) { F q = max(fabsf(x - ox), fabsf(z - oz)); c = q < 2.1f ? mix(k, W, .72f) : k; };
  if (l && u) yard(R, -4.5f, -4.5f); else if (r && u) yard(G, 4.5f, -4.5f); else if (l && d) yard(Bl, -4.5f, 4.5f); else if (r && d) yard(Y, 4.5f, 4.5f);
  else { if (cx > 5 && cx < 9 && cz > 5 && cz < 9) c = fabsf(x) > fabsf(z) ? (x < 0 ? R : Y) : (z < 0 ? G : Bl);
    else { if (cz == 7 && cx > 0 && cx < 6) c = R; if (cz == 7 && cx > 8 && cx < 14) c = Y; if (cx == 7 && cz > 0 && cz < 6) c = G; if (cx == 7 && cz > 8 && cz < 14) c = Bl; if (cx == 1 && cz == 6) c = R; if (cx == 8 && cz == 1) c = G; if (cx == 13 && cz == 8) c = Y; if (cx == 6 && cz == 13) c = Bl;
      F fx = fabsf(x + 7.5f - cx - .5f), fz = fabsf(z + 7.5f - cz - .5f); if (max(fx, fz) > .465f) c = hex(0xB9C6EA); } }
  return c;
}
V material(V p, V n, F &spec, F &sss, F &emit) {
  int m = B.m, w = B.who; V l = B.lp; spec = .25f; sss = 0; emit = 0; const Person &c = P[w < 4 ? w : 1];
  switch (m) {
    case SKIN: sss = 1; return hex(0xFFCBA4);
    case FACE: sss = 1; return faceColor(l, c, spec);
    case HAIR: { spec = .5f; F s = sinf(atan2f(l.x, l.z + .3f) * 26 + l.y * 2) * .5f + .5f; return c.hair * mixf(.82f, 1.18f, s); }
    case CLOTH: { if (w == 99) return hex(0x7A4BFF); V k = P[w].cloth; if (fabsf(l.x) < .022f && l.y < -1.25f && l.z > 0) return hex(0xE8ECFF); return k; }
    case CLOTH2: return P[w].cloth2;
    case WHITE: if (w == 77 && l.z > .3f) { F e = len(V(l.x, (l.y - .55f), 0)); if (e < .25f && e > .17f) return hex(0x7A4BFF); if (e <= .17f) return hex(0xFFC928); } return hex(0xF7F8FF);
    case DARK: spec = .7f; if (w == 2) { V q = l; F ax = fabsf(q.x); F e = sqrtf(powf((ax - .34f) / .13f, 2) + powf((q.y - .05f) / .2f, 2)); F y = q.y + .28f - .25f * q.x * q.x; if (e < 1 || (fabsf(y) < .035f && ax < .24f)) { emit = 1.2f; return hex(0x6BFFF0); } return hex(0x161A4A); } return hex(0x23264D);
    case GOLD: spec = 1.1f; return hex(0xFFB81C); case RED: spec = .7f; return hex(0xF2323C); case GREEN: spec = .7f; return hex(0x1DBB58); case BLUE: spec = .7f; return hex(0x2A72F5); case YELLOW: spec = .7f; return hex(0xFFC01E);
    case PURPLE: return hex(0x7A3FF2); case PINK: spec = .5f; return hex(0xFF7FB2); case CYAN: spec = .8f; return hex(0x2CCBF0); case ORANGE: spec = .7f; return hex(0xFF9A1F);
    case GRASS: { spec = .02f; F s = sinf(l.x * 1.3f + sinf(l.z)) * sinf(l.z * 1.7f); return mix(hex(0x58C93F), hex(0x8BE04E), .5f + .5f * s); }
    case LEAF: spec = .1f; return mix(hex(0x2FA83F), hex(0x7DDB45), ss(.6f, 2.0f, l.y)); case TRUNK: spec = .05f; return hex(0x8A5230);
    case BOARD: spec = .5f; return n.y > .7f ? boardColor(l) : hex(0xE6EAFB);
    case CAT: case CATFACE: {
      V o = hex(0xFF9E3D), wh = hex(0xFFF6EA); F s = ss(-.1f, .2f, sinf(l.y * 7 + fabsf(l.x) * 2)) * ss(.35f, .7f, fabsf(l.x)); V k = mix(o, hex(0xE5701B), s * .75f); if (m == CAT) { F b = sqrtf(l.x * l.x / .2f + powf(l.y + 1.6f, 2) / .5f); return l.z > 0 ? mix(k, wh, 1 - ss(.85f, 1.05f, b)) : k; }
      if (l.z > 0) { F top = max(max(fabsf(l.x) - .06f, fabsf(l.y - .62f) - .2f), 0.f); F t2 = max(fabsf(fabsf(l.x) - .22f) - .05f, fabsf(l.y - .62f) - .14f); if (top <= 0 || t2 < 0) k = hex(0xE5701B); else if (l.y > .3f) k = o;
        F mz = sqrtf(l.x * l.x / .36f + powf(l.y + .36f, 2) / .12f); k = mix(k, wh, 1 - ss(.9f, 1.05f, mz)); V ink = hex(0x3A1A12); F ax = fabsf(l.x);
        F y = l.y - (.02f + .13f * (1 - powf((ax - .42f) / .2f, 2))); F e = max(fabsf(y) / .036f, (fabsf(ax - .42f) - .19f) / .03f); k = mix(k, ink, 1 - ss(.8f, 1.15f, e));
        F mo = sqrtf(l.x * l.x / .05f + powf(l.y + .36f, 2) / .055f); if (l.y < -.34f) { V mc = l.y < -.47f ? hex(0xFF7A80) : hex(0x7A1722); k = mix(k, mc, 1 - ss(.92f, 1.f, mo)); }
        F bl = sqrtf(powf((ax - .68f) / .16f, 2) + powf((l.y + .22f) / .1f, 2)); k = mix(k, hex(0xFF7D6E), .6f * (1 - ss(.4f, 1.1f, bl))); }
      return k; }
    case ORB: { spec = 1.2f; V d = norm(l); F s = ss(.0f, 1.f, d.y * .5f + .5f); F r = ss(.93f, .99f, sinf(d.y * 14)); emit = .22f; return mix(mix(hex(0x5B1FD6), hex(0x3B7BFF), s), hex(0xB18CFF), r * .5f); }
    case ROAD: { spec = .05f; V q = ry(l, .75f); if (fabsf(q.x) > 8.2f) return mix(hex(0x5CCB3E), hex(0x7FDB4B), (int)floorf(q.z * .4f) & 1); if (fabsf(q.x) > 7.4f) return ((int)floorf(q.z * .7f) & 1) ? hex(0xF23B3B) : hex(0xF7F8FF); if (fabsf(q.x) < .13f && fmodf(q.z + 100, 3) < 1.7f) return hex(0xFFFFFF); return hex(0x5A5F88); }
    case GLASS: emit = .9f; return hex(0x9FE8FF);
    case STONE: spec = .15f; if (scene == "hero") return hex(0xE3C6F5); return hex(0xCDD5EE); case ROOF: return hex(0x7C4DEB);
    case FLAG: return ((int)floorf(l.x * 2.5f + 50) + (int)floorf(l.y * 2.5f + 50)) & 1 ? hex(0x1B1D3A) : hex(0xFAFBFF);
    case DICE: { spec = .7f; V q = {fabsf(l.x), fabsf(l.y), fabsf(l.z)}; F u, v; int k; if (q.x > q.y && q.x > q.z) { u = l.y; v = l.z; k = l.x > 0 ? 3 : 4; } else if (q.y > q.z) { u = l.x; v = l.z; k = l.y > 0 ? 5 : 2; } else { u = l.x; v = l.y; k = l.z > 0 ? 6 : 1; }
      F best = 9; auto dot2 = [&](F a, F b) { best = min(best, sqrtf((u - a) * (u - a) + (v - b) * (v - b))); }; F o = .44f; if (k & 1) dot2(0, 0); if (k > 1) { dot2(o, o); dot2(-o, -o); } if (k > 3) { dot2(o, -o); dot2(-o, o); } if (k == 6) { dot2(o, 0); dot2(-o, 0); }
      V base = scene == "hero" ? hex(0xE8489F) : hex(0xFAFBFF), pip = scene == "hero" ? hex(0xFFFFFF) : hex(0x23264D); return mix(pip, base, ss(.15f, .18f, best)); }
  }
  return V(.5f);
}

F noise(F x, F y) { auto h = [](int a, int b) { unsigned n = a * 374761393u + b * 668265263u; n = (n ^ (n >> 13)) * 1274126177u; return ((n ^ (n >> 16)) & 65535) / 65535.f; }; int i = (int)floorf(x), j = (int)floorf(y); F u = x - i, v = y - j; u = u * u * (3 - 2 * u); v = v * v * (3 - 2 * v); return mixf(mixf(h(i, j), h(i + 1, j), u), mixf(h(i, j + 1), h(i + 1, j + 1), u), v); }
F fbm(F x, F y) { F a = 0, s = .5f; for (int i = 0; i < 5; i++) { a += s * noise(x, y); x = x * 2.03f + 7; y = y * 2.03f + 3; s *= .5f; } return a; }
V sky(V d, F u, F v) {
  if (scene == "quiz" || scene == "xo") { F r = sqrtf((u - .5f) * (u - .5f) + (v - .5f) * (v - .5f) * .6f); F a = atan2f(v - .5f, u - .5f); F ray = ss(.45f, .55f, sinf(a * 12) * .5f + .5f); V c = mix(hex(0x8B4DFF), hex(0x2A1C9E), ss(0, .65f, r)); return c * (1 + .13f * ray * ss(.1f, .4f, r)); }
  F t = cl(v); V top = scene == "hero" ? hex(0x4B6BFF) : hex(0x3E8BFF), mid = scene == "hero" ? hex(0x9A8BFF) : hex(0x86C8FF), low = scene == "hero" ? hex(0xFFC4EE) : hex(0xE2F6FF);
  if (scene == "ludo") { top = hex(0x2E5BFF); mid = hex(0x6B6BFF); low = hex(0xB28CFF); }
  V c = t < .5f ? mix(low, mid, t * 2) : mix(mid, top, t * 2 - 1);
  if (scene != "ludo") { F n = fbm(u * (scene == "hero" ? 7 : 4) + 3, v * 5.5f); F k = ss(.5f, .68f, n + .1f * (1 - fabsf(v - .55f) * 2)); c = mix(c, scene == "hero" ? hex(0xFFEAFB) : V(1), k * .85f); }
  return c;
}
int main(int ac, char **av) {
  scene = av[1]; int W = atoi(av[2]), H = atoi(av[3]), A = atoi(av[4]); bool alpha = scene.rfind("av", 0) == 0;
  V ro, ta; F fov; F shift = ac > 6 ? atof(av[6]) : 0, zoom = ac > 7 ? atof(av[7]) : 1, lift = ac > 8 ? atof(av[8]) : 0;
  if (scene == "hero") { ro = {-.4f + shift, .35f + lift, 17}; ta = {-.4f + shift, -.1f + lift, 0}; fov = .245f * zoom; }
  else if (alpha) { ro = {0, .1f, 9.5f}; ta = {0, scene[2] == '4' ? .02f : -.02f, 0}; fov = .168f; }
  else if (scene == "ludo") { ro = {3.5f, 15.5f, 15.5f}; ta = {.1f, .35f, .3f}; fov = .36f; }
  else if (scene == "xo") { ro = {8.5f, 8.2f, 14.5f}; ta = {.1f, .35f, 0}; fov = .33f; }
  else if (scene == "quiz") { ro = {0, 0, 14}; ta = {0, 0, 0}; fov = .27f; }
  else { ro = {.6f, 3.1f, 10.8f}; ta = {.2f, 1.75f, -.2f}; fov = .32f; }
  V f = norm(ta - ro), r = norm(cross(f, {0, 1, 0})), up = cross(r, f); vector<F> img(W * H * 4);
#pragma omp parallel for schedule(dynamic, 4)
  for (int y = 0; y < H; y++) for (int x = 0; x < W; x++) {
    V sum(0); F cov = 0;
    for (int s = 0; s < A * A; s++) {
      F px = x + (s % A + .5f) / A, py = y + (s / A + .5f) / A; F u = (px * 2 - W) / H * fov, v = (H - py * 2) / H * fov; V rd = norm(f + r * u + up * v);
      F t = scene == "hero" ? 10 : 3, d = 1; F tmax = 60; int i = 0; for (; i < 220 && t < tmax; i++) { d = dist(ro + rd * t); if (d < .0008f * t) break; t += d * .85f; }
      V c; bool hit = t < tmax && i < 220;
      if (hit) {
        V p = ro + rd * t; Best keep; F e = .0011f * t * .5f; V n = norm(V(dist(p + V(e, 0, 0)) - dist(p - V(e, 0, 0)), dist(p + V(0, e, 0)) - dist(p - V(0, e, 0)), dist(p + V(0, 0, e)) - dist(p - V(0, 0, e))));
        map(p); keep = B; F spec, sss, emit; V al = material(p, n, spec, sss, emit); int m = keep.m;
        F sh = 1, tt = .03f; V L = sunDir; for (int k = 0; k < 44 && tt < 9; k++) { F h = dist(p + n * .015f + L * tt); sh = min(sh, 9 * h / tt); if (sh < .01f) break; tt += cl(h * .9f, .03f, .5f); } sh = cl(sh); sh = sh * sh * (3 - 2 * sh);
        F ao = 0, sc = 1; for (int k = 1; k < 6; k++) { F h = .07f * k * (scene == "ludo" ? 2 : 1); ao += (h - dist(p + n * h)) * sc; sc *= .75f; } ao = cl(1 - ao * 1.05f); ao = ao * ao * .6f + ao * .4f;
        F nl = dot(n, L); F dif = sss ? cl(nl * .75f + .25f) : cl(nl); V hv = norm(L - rd); F fr = powf(cl(1 + dot(n, rd)), 3.2f);
        V lit = V(2.55f, 2.35f, 2.05f) * (dif * mixf(sh, 1, sss * .18f)); lit = lit + V(.62f, .72f, 1.15f) * ((.55f + .45f * n.y) * ao); lit = lit + V(.55f, .3f, .45f) * (cl(.5f - .5f * n.y) * ao * .8f);
        F back = cl(dot(n, norm({.7f, .25f, -.75f}))); lit = lit + V(.9f, .8f, 1.5f) * (back * ao * .55f);
        if (sss) lit = lit + V(.32f, .1f, .06f) * ((1 - dif) * .8f);
        c = al * lit * .62f; F sp = powf(cl(dot(n, hv)), 60) * spec * sh * 1.9f + powf(cl(dot(n, hv)), 14) * spec * .16f; c = c + V(1, .97f, .92f) * sp; c = c + V(.75f, .8f, 1.2f) * (fr * ao * (.3f + spec * .45f)); c = c + al * emit;
        if (m == GOLD || m == ORB) { V rf = rd - n * (2 * dot(rd, n)); c = c + (m == GOLD ? V(1, .72f, .25f) : V(.7f, .75f, 1.3f)) * (ss(-.1f, .9f, rf.y) * (.18f + .5f * fr)); }
        if (scene == "hero") c = mix(c, hex(0xC9A6FF), ss(19, 40, t) * .62f); if (scene == "racing") c = mix(c, hex(0xBFE6FF), ss(16, 46, t) * .85f);
        cov += 1;
      } else c = alpha ? V(0) : sky(rd, px / W, 1 - py / H);
      c = {c.x / (1 + c.x * .28f), c.y / (1 + c.y * .28f), c.z / (1 + c.z * .28f)}; c = c * 1.18f; sum = sum + V(cl(c.x), cl(c.y), cl(c.z));
    }
    F k = alpha ? max(cov, 1.f) : A * A; sum = sum * (1 / k); F g = dot(sum, {.3f, .59f, .11f}); sum = mix(V(g), sum, 1.12f); F *o = &img[(y * W + x) * 4]; o[0] = sum.x; o[1] = sum.y; o[2] = sum.z; o[3] = alpha ? cov / (A * A) : 1;
  }
  FILE *o = fopen(av[5], "wb"); fprintf(o, "P7\nWIDTH %d\nHEIGHT %d\nDEPTH 4\nMAXVAL 255\nTUPLTYPE RGB_ALPHA\nENDHDR\n", W, H);
  for (int i = 0; i < W * H * 4; i++) { F v = cl(img[i]); fputc((int)((i & 3) == 3 ? v * 255 + .5f : powf(v, 1 / 2.2f) * 255 + .5f), o); } fclose(o);
}
