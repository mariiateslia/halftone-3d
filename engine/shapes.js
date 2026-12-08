// Shape library for contour-3d. Every shape is a GLSL function body that
// returns a signed distance for a point `p` in object space. Keep figures
// inside a sphere of radius ~1.15 centred on the origin (y up), so they frame
// the same way and the contour count means the same thing on every shape.
//
// A body may use the helpers in HELPERS below. Distances must not
// overestimate: if a deformation stretches space, multiply the result by a
// factor < 1 (0.5 to 0.8) so the raymarcher does not step through the surface.

export const HELPERS = /* glsl */ `
float dot2(vec2 v){ return dot(v, v); }
mat2 rot2(float a){ float c = cos(a), s = sin(a); return mat2(c, -s, s, c); }
float smin(float a, float b, float k){ float h = clamp(0.5 + 0.5 * (b - a) / k, 0.0, 1.0); return mix(b, a, h) - k * h * (1.0 - h); }
float smax(float a, float b, float k){ return -smin(-a, -b, k); }
float sdSphere(vec3 p, float r){ return length(p) - r; }
float sdBox(vec3 p, vec3 b){ vec3 q = abs(p) - b; return length(max(q, 0.0)) + min(max(q.x, max(q.y, q.z)), 0.0); }
float sdRoundBox(vec3 p, vec3 b, float r){ return sdBox(p, b - r) - r; }
float sdTorus(vec3 p, float R, float r){ return length(vec2(length(p.xz) - R, p.y)) - r; }
float sdCapsule(vec3 p, vec3 a, vec3 b, float r){ vec3 pa = p - a, ba = b - a; float h = clamp(dot(pa, ba) / dot(ba, ba), 0.0, 1.0); return length(pa - ba * h) - r; }
float sdCylinder(vec3 p, float h, float r){ vec2 d = abs(vec2(length(p.xz), p.y)) - vec2(r, h); return min(max(d.x, d.y), 0.0) + length(max(d, 0.0)); }
float sdCone(vec3 p, float h, float r){ // apex at +h, base radius r at -h
  vec2 q = vec2(length(p.xz), p.y);
  vec2 a = vec2(0.0, h), b = vec2(r, -h);
  vec2 ba = b - a, pa = q - a;
  float t = clamp(dot(pa, ba) / dot(ba, ba), 0.0, 1.0);
  float side = length(pa - ba * t);
  float base = length(q - vec2(min(q.x, r), -h));
  float d = min(side, base);
  bool inside = q.y > -h && q.x < r * (h - q.y) / (2.0 * h);
  return inside ? -d : d;
}
float sdPyramid(vec3 p, float h){ // base 1x1 on y=0, apex at y=h
  float m2 = h * h + 0.25;
  p.xz = abs(p.xz);
  p.xz = (p.z > p.x) ? p.zx : p.xz;
  p.xz -= 0.5;
  vec3 q = vec3(p.z, h * p.y - 0.5 * p.x, h * p.x + 0.5 * p.y);
  float s = max(-q.x, 0.0);
  float t = clamp((q.y - 0.5 * p.z) / (m2 + 0.25), 0.0, 1.0);
  float a = m2 * (q.x + s) * (q.x + s) + q.y * q.y;
  float b = m2 * (q.x + 0.5 * t) * (q.x + 0.5 * t) + (q.y - m2 * t) * (q.y - m2 * t);
  float d2 = min(q.y, -q.x * m2 - q.y * 0.5) > 0.0 ? 0.0 : min(a, b);
  return sqrt((d2 + q.z * q.z) / m2) * sign(max(q.z, -p.y));
}
float sdOctahedron(vec3 p, float s){ p = abs(p); return (p.x + p.y + p.z - s) * 0.57735027; }
// 2D shapes, extruded with extrude() or puffed with pillow()
float sdHeart2(vec2 p){ p.x = abs(p.x); if (p.y + p.x > 1.0) return sqrt(dot2(p - vec2(0.25, 0.75))) - sqrt(2.0) / 4.0; return sqrt(min(dot2(p - vec2(0.0, 1.0)), dot2(p - 0.5 * max(p.x + p.y, 0.0)))) * sign(p.x - p.y); }
float sdStar5(vec2 p, float r, float rf){
  const vec2 k1 = vec2(0.809016994375, -0.587785252292);
  const vec2 k2 = vec2(-k1.x, k1.y);
  p.x = abs(p.x);
  p -= 2.0 * max(dot(k1, p), 0.0) * k1;
  p -= 2.0 * max(dot(k2, p), 0.0) * k2;
  p.x = abs(p.x);
  p.y -= r;
  vec2 ba = rf * vec2(-k1.y, k1.x) - vec2(0, 1);
  float h = clamp(dot(p, ba) / dot(ba, ba), 0.0, r);
  return length(p - ba * h) * sign(p.y * ba.x - p.x * ba.y);
}
float extrude(float d2, float z, float h){ vec2 w = vec2(d2, abs(z) - h); return min(max(w.x, w.y), 0.0) + length(max(w, 0.0)); }
float pillow(float d2, float z, float h){ // thickest in the middle, thin at the rim
  float t = h * sqrt(clamp(-d2 * 4.0, 0.0, 1.0));
  return max(d2, abs(z) - t) * 0.7;
}
// value noise for surfaces that need detail as they turn
float hash3(vec3 p){ p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
float vnoise(vec3 x){
  vec3 i = floor(x), f = fract(x); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(hash3(i + vec3(0,0,0)), hash3(i + vec3(1,0,0)), f.x), mix(hash3(i + vec3(0,1,0)), hash3(i + vec3(1,1,0)), f.x), f.y),
             mix(mix(hash3(i + vec3(0,0,1)), hash3(i + vec3(1,0,1)), f.x), mix(hash3(i + vec3(0,1,1)), hash3(i + vec3(1,1,1)), f.x), f.y), f.z);
}
float fbm(vec3 p){ float a = 0.5, s = 0.0; for (int i = 0; i < 4; i++) { s += a * vnoise(p); p *= 2.03; a *= 0.5; } return s; }
`;

// name: { glsl, accent?, motion? }. `accent` is a GLSL body returning 1.0 where the
// part takes the accent colour (a ring, fins, a stem), 0.0 elsewhere; `motion` is a
// suggestion the engine uses when the caller did not choose.
export const SHAPES = {
  sphere: { glsl: `return sdSphere(p, 0.95);` },
  globe: { glsl: `return sdSphere(p, 0.95);`, accent: `return step(0.5, fbm(p * 1.2 + 3.1));` },
  moon: {
    glsl: `
      float d = sdSphere(p, 0.95);
      // craters: shallow spherical bites at fixed spots
      vec3 c[6] = vec3[6](vec3(0.5,0.55,0.55), vec3(-0.6,0.2,0.6), vec3(0.1,-0.5,0.8), vec3(-0.3,0.7,-0.55), vec3(0.75,-0.3,-0.45), vec3(-0.65,-0.55,-0.3));
      float r[6] = float[6](0.32, 0.24, 0.28, 0.22, 0.3, 0.2);
      for (int i = 0; i < 6; i++) d = smax(d, -(length(p - normalize(c[i]) * (0.95 + r[i] * 0.3)) - r[i]), 0.025);
      return d + 0.03 * (fbm(p * 4.0) - 0.5);`
  },
  saturn: {
    glsl: `
      float body = sdSphere(p, 0.62);
      vec3 q = p; q.xy = rot2(0.42) * q.xy;
      float ring = max(abs(length(q.xz) - 0.98) - 0.2, abs(q.y) - 0.015);
      return min(body, ring);`, level: true,
    accent: `return step(0.03, sdSphere(p, 0.62));`
  },
  torus: { glsl: `vec3 q = p; q.yz = rot2(0.9) * q.yz; return sdTorus(q, 0.68, 0.3);` },
  cube: { glsl: `vec3 q = p; q.xz = rot2(0.6) * q.xz; q.xy = rot2(0.5) * q.xy; return sdRoundBox(q, vec3(0.6), 0.08);` },
  pyramid: { glsl: `vec3 q = p; q.xz = rot2(0.5) * q.xz; return sdPyramid((q + vec3(0.0, 0.75, 0.0)) / 1.7, 0.95) * 1.7;`, level: true },
  diamond: {
    glsl: `
      vec3 q = p; q.y -= 0.15;
      float a = atan(q.z, q.x); float k = 6.2831853 / 8.0;
      a = mod(a + k * 0.5, k) - k * 0.5; vec2 r = vec2(cos(a), sin(a)) * length(q.xz);
      vec3 f = vec3(r.x, q.y, r.y);
      float crown = max(f.y - 0.32, dot(f.xy - vec2(0.62, 0.0), normalize(vec2(0.55, 1.0))));
      float pav = dot(f.xy - vec2(0.95, 0.0), normalize(vec2(1.0, -0.85)));
      float girdle = max(f.x - 0.98, -f.y - 0.95);
      return max(max(crown, pav), girdle) * 0.8;`
  },
  heart: {
    glsl: `
      // two lobes and a point, blended: rounder than an extruded outline
      vec3 q = p; q.x = abs(q.x);
      float lobe = length((q - vec3(0.36, 0.3, 0.0)) * vec3(1.0, 1.0, 1.6)) - 0.46;
      vec2 w = vec2(length(q.xz * vec2(1.0, 1.6)), q.y);
      float point = dot(w - vec2(0.0, -0.9), normalize(vec2(0.88, -0.48)));
      point = max(point, q.y - 0.35);
      return smin(lobe * 0.62, point * 0.62, 0.12);`,
    motion: 'sway'
  },
  star: { glsl: `return pillow(sdStar5(p.xy, 1.0, 0.45), p.z, 0.28);`, motion: 'sway' },
  atom: {
    glsl: `
      float d = sdSphere(p, 0.24);
      for (int i = 0; i < 3; i++) {
        vec3 q = p; q.xz = rot2(float(i) * 2.0944) * q.xz; q.yz = rot2(1.15) * q.yz;
        d = min(d, sdTorus(q, 0.95, 0.035));
      }
      return d;`,
    accent: `return step(length(p), 0.3);`
  },
  mountain: {
    glsl: `
      float r = length(p.xz);
      float h = 0.9 * exp(-r * r * 1.6) - 0.55 + 0.22 * (fbm(vec3(p.xz * 2.2, 1.7)) - 0.5) * smoothstep(0.0, 0.6, r);
      float d = (p.y - h) * 0.5;
      d = max(d, r - 1.15);
      return max(d, -p.y - 0.6);`, level: true,
    accent: `return step(0.16, p.y);`
  },
  hills: {
    glsl: `
      float h = 0.18 * sin(p.x * 3.1) * cos(p.z * 2.7) + 0.25 * (fbm(vec3(p.xz * 1.6, 0.3)) - 0.5) - 0.2;
      float d = (p.y - h) * 0.5;
      d = max(d, sdBox(vec3(p.x, 0.0, p.z), vec3(1.0, 1.0, 1.0)));
      return max(d, -p.y - 0.5);`, level: true,
    
  },
  vase: {
    glsl: `
      float y = clamp(p.y, -0.95, 0.95);
      float r = 0.4 + 0.24 * sin(y * 2.6 + 0.9) - 0.1 * smoothstep(0.5, 0.95, y);
      return max((length(p.xz) - r) * 0.75, abs(p.y) - 0.95);`, level: true
  },
  cup: {
    glsl: `
      float body = sdCylinder(p + vec3(0.18, 0.0, 0.0), 0.6, 0.55);
      body = max(body, -sdCylinder(p + vec3(0.18, -0.08, 0.0), 0.6, 0.48));
      vec3 q = p - vec3(0.42, 0.0, 0.0); q = q.xzy;
      float handle = sdTorus(q, 0.28, 0.06);
      handle = max(handle, -(p.x - 0.4));
      return min(body, handle);`, level: true
  },
  apple: {
    glsl: `
      vec3 q = p; q.y *= 1.08;
      float r = length(q.xz);
      float d = length(q) - 0.85 + 0.12 * exp(-r * r * 12.0) * smoothstep(-0.2, 0.8, q.y) + 0.08 * exp(-r * r * 14.0) * smoothstep(0.2, -0.8, q.y);
      d *= 0.8;
      float stem = sdCapsule(p, vec3(0.0, 0.62, 0.0), vec3(0.08, 1.02, 0.0), 0.035);
      return min(d, stem);`, level: true,
    accent: `return step(0.62, p.y) * step(length(p.xz), 0.12);`
  },
  rocket: {
    glsl: `
      float y = p.y;
      float t = clamp((y - 0.15) / 0.9, 0.0, 1.0);
      float r = 0.3 * (1.0 - t * t) - 0.05 * smoothstep(-0.55, -0.95, y);
      float body = max((length(p.xz) - r) * 0.8, max(y - 1.05, -y - 0.92));
      float nozzle = max(sdCone(p - vec3(0.0, -0.98, 0.0), 0.1, 0.17), -(length(p.xz) - 0.09));
      float a = atan(p.z, p.x); float k = 6.2831853 / 3.0; a = mod(a, k) - k * 0.5;
      vec2 f = vec2(cos(a), sin(a)) * length(p.xz);
      float tri = max(max(0.2 - f.x, -0.92 - y), dot(vec2(f.x, y) - vec2(0.28, -0.25), normalize(vec2(0.65, 0.32))));
      float fin = max(tri, abs(f.y) - 0.022);
      return min(min(body, fin * 0.8), nozzle);`, level: true,
    accent: `float t = clamp((p.y - 0.15) / 0.9, 0.0, 1.0); return max(step(0.3 * (1.0 - t * t) + 0.02, length(p.xz)), step(p.y, -0.9));`
  },
  tree: {
    glsl: `
      float d = sdCylinder(p + vec3(0.0, 0.85, 0.0), 0.18, 0.1);
      for (int i = 0; i < 3; i++) {
        float fi = float(i);
        d = min(d, sdCone(p - vec3(0.0, -0.35 + fi * 0.42, 0.0), 0.42 - fi * 0.04, 0.75 - fi * 0.17));
      }
      return d;`, level: true,
    accent: `return step(p.y, -0.72);`
  },
  twist: {
    glsl: `
      vec3 q = p; q.xz = rot2(q.y * 1.6) * q.xz;
      return sdRoundBox(q, vec3(0.42, 0.95, 0.42), 0.08) * 0.6;`
  },
  blob: { glsl: `return (sdSphere(p, 0.82) + 0.12 * sin(p.x * 5.0) * sin(p.y * 4.0) * sin(p.z * 5.0)) * 0.75;` },
  capsule: { glsl: `vec3 q = p; q.xy = rot2(0.6) * q.xy; return sdCapsule(q, vec3(0.0, -0.55, 0.0), vec3(0.0, 0.55, 0.0), 0.42);` },
  cylinder: { glsl: `return sdCylinder(p, 0.8, 0.6) - 0.02;`, level: true },
  cone: { glsl: `return sdCone(p, 0.9, 0.75);`, level: true }
};

const SYNONYMS = {
  ball: 'sphere', orb: 'sphere', planet: 'saturn', earth: 'globe', world: 'globe',
  donut: 'torus', doughnut: 'torus', ring: 'torus', box: 'cube', block: 'cube',
  gem: 'diamond', jewel: 'diamond', crystal: 'diamond', love: 'heart',
  peak: 'mountain', fuji: 'mountain', 'mount fuji': 'mountain', volcano: 'mountain',
  landscape: 'hills', terrain: 'hills', mug: 'cup', coffee: 'cup', pot: 'vase',
  launch: 'rocket', spaceship: 'rocket', pine: 'tree', 'christmas tree': 'tree',
  science: 'atom', physics: 'atom', pill: 'capsule', spiral: 'twist', organic: 'blob'
};

// Returns { name, glsl, accent?, motion? } for a known shape, or
// { name, text } when the word should be set in 3D letters.
export function resolveShape(word) {
  const key = String(word || '').trim().toLowerCase();
  const name = SHAPES[key] ? key : SYNONYMS[key];
  if (name) return { name, ...SHAPES[name] };
  return { name: 'text', text: String(word || '').trim() || 'Hello' };
}
