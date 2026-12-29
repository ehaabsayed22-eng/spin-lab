// The opening scene: a racket brushes a wet ball in slow motion and the spin throws the water off.
import * as THREE from "three";
import { EffectComposer } from "three/addons/postprocessing/EffectComposer.js";
import { RenderPass } from "three/addons/postprocessing/RenderPass.js";
import { ShaderPass } from "three/addons/postprocessing/ShaderPass.js";
import { UnrealBloomPass } from "three/addons/postprocessing/UnrealBloomPass.js";
import { addRacket } from "./table_and_racket.js";

const CONTACT = 1.15,
  FREEZE = 0.14,
  END = 4.2; // seconds
const V = (...n) => new THREE.Vector3(...n);
const random = (low, high) => low + Math.random() * (high - low);
const ease = x => x * x * (3 - 2 * x);
const clamp = x => Math.min(1, Math.max(0, x));

const shared = {
  time: { value: 0 },
  burst: { value: 0 },
  aspect: { value: 1 },
  cell: { value: 10 },
}; // cell: size of a printed dot in pixels

const NOISE = `
  float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
  float noise(vec2 p) {
    vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f);
    return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
  }
  float clouds(vec2 p) { return noise(p) * .5 + noise(p * 2.1 + 7.) * .3 + noise(p * 4.3 + 3.) * .2; }`;

// Comic printing: shades are made of dots
const PRINT =
  NOISE +
  `
  uniform float time, burst, aspect, cell;
  float dots(float amount, float size) {
    vec2 g = mat2(.866, .5, -.5, .866) * gl_FragCoord.xy / (cell * size);
    float edge = 1.1 / (cell * size), r = length(fract(g) - .5);
    return amount <= .01 ? 0. : amount >= .99 ? 1. : smoothstep(edge, -edge, r - sqrt(amount) * .74);
  }
  float hatch(float size) {
    float g = (gl_FragCoord.x + gl_FragCoord.y) / (cell * size);
    return smoothstep(.34, .22, abs(fract(g) - .5));
  }`;

// The sky. The drops use it too, so each one shows a small copy of the scene.
const SKY =
  PRINT +
  `
  vec3 tone(vec3 a, vec3 b, float t) {
    #ifdef PLAIN
      return mix(a, b, t);
    #else
      return mix(a, b, mix(t, dots(t, 1.), .62));
    #endif
  }
  vec3 sky(vec2 p) {
    float far = length(p), warm = dot(p, vec2(.78, -.52));
    vec3 c = tone(vec3(.05, .93, 1.), vec3(.02, .40, 1.), smoothstep(.08, .72, far));
    c = tone(c, vec3(.16, .05, .80), smoothstep(.50, 1.25, far + p.y * .12));
    c = tone(c, vec3(.05, .01, .30), smoothstep(1.05, 2.1, far - warm * .5));
    c = tone(c, vec3(1., .07, .50), smoothstep(.22, .80, warm));
    c = tone(c, vec3(1., .47, .05), smoothstep(.62, 1.20, warm));
    c = tone(c, vec3(1., .88, .20), smoothstep(1.10, 1.75, warm));
    return mix(vec3(.012, .02, .12) + vec3(.0, .05, .28) * smoothstep(1.1, .0, far), c, burst);
  }`;

function background() {
  return new THREE.Mesh(
    new THREE.PlaneGeometry(2, 2),
    new THREE.ShaderMaterial({
      uniforms: shared,
      depthTest: false,
      depthWrite: false,
      vertexShader: `varying vec2 p; void main() { p = position.xy; gl_Position = vec4(position.xy, 1., 1.); }`,
      fragmentShader:
        SKY +
        `varying vec2 p;
      void main() {
        vec2 q = vec2(p.x * aspect, p.y) - vec2(.05, .18);
        float far = length(q), turn = atan(q.y, q.x) / 6.28318 + .5;
        vec3 c = sky(q);

        float wedge = turn * 46., id = floor(wedge), side = abs(fract(wedge) - .5), pick = hash(vec2(id, 3.));
        float wide = (.12 + .34 * hash(vec2(id, 8.))) * smoothstep(.30 + .5 * pick, 1.5, far);
        float soft = length(fwidth(q)) / max(far, .05) * 7.3, ray = smoothstep(soft, -soft, side - wide) * burst;
        if (pick > .62) c = mix(c, min(c * 1.35 + .16, 1.), ray);
        else if (pick < .30) c = mix(c, c * vec3(.42, .36, .70), ray * mix(1., hatch(1.6), smoothstep(1.2, .7, far)));

        float ring = smoothstep(.55, .85, far) * smoothstep(1.55, 1.05, far) * burst;
        if (ring > .02 && noise(q * 2.3 + 11.) > .42) {
          vec2 g = q * 8.5;
          float blob = 1.;
          for (int i = -1; i <= 1; i++) for (int j = -1; j <= 1; j++) {
            vec2 at = floor(g) + vec2(i, j), spot = at + .5 + .36 * vec2(sin(hash(at) * 40. + time * .3), cos(hash(at + 5.) * 40. + time * .3));
            float size = min((noise(spot / 8.5 * 2.3 + 11.) - .58) * 1.5 * ring, .34);
            if (size > .02) blob = min(blob, length(g - spot) - .32 * hash(at + 9.) - size * .9);
          }
          float line = length(fwidth(q)) * 8.;
          c = mix(c, mix(vec3(.30, 1., 1.), vec3(1., .85, .30), step(.25, q.x - q.y)), smoothstep(line, -line, blob - .035));
          c = mix(c, vec3(.05, .01, .24), smoothstep(line, -line, blob + .03));
        }
        gl_FragColor = vec4(c, 1.);
      }`,
    }),
  );
}

// Comic shading
function painted(light, shade, { pattern = "", rims = 1, lift = 0 } = {}) {
  return new THREE.ShaderMaterial({
    uniforms: {
      ...shared,
      light: { value: new THREE.Color(light) },
      shade: { value: new THREE.Color(shade) },
    },
    vertexShader: `varying vec3 n, v, o;
      void main() { o = position; n = normalize(normalMatrix * normal); vec4 m = modelViewMatrix * vec4(position, 1.); v = -normalize(m.xyz); gl_Position = projectionMatrix * m; }`,
    fragmentShader:
      PRINT +
      `uniform vec3 light, shade; varying vec3 n, v, o;
      void main() {
        vec3 N = normalize(n), L = normalize(vec3(-.42, .78, .52));
        float d = dot(N, L) + ${lift.toFixed(2)}, dark = dots(smoothstep(.42, -.12, d), .8);
        vec3 c = light;
        ${pattern}
        c = mix(c, c * shade, dark);
        c = mix(c, c * vec3(.30, .16, .55), hatch(1.1) * smoothstep(-.18, -.32, d));
        c = mix(c, min(c * 1.18 + .07, 1.), smoothstep(.70, .72, d) * step(${lift.toFixed(2)}, .01));
        float edge = 1. - max(dot(N, v), 0.);
        float rim = smoothstep(.60, .64, edge) * (.3 + .7 * burst) * ${rims.toFixed(2)};
        c = mix(c, vec3(.15, .95, 1.), rim * smoothstep(.10, .22, -N.x) * step(d, .6));
        c = mix(c, vec3(1., .10, .62), rim * smoothstep(.10, .22, N.x) * step(d, .6));
        c = mix(c, vec3(1.), smoothstep(.960, .966, dot(N, normalize(L + v))));
        gl_FragColor = vec4(c, 1.);
      }`,
  });
}

function outline(mesh, width) {
  mesh.add(
    new THREE.Mesh(
      mesh.geometry,
      new THREE.ShaderMaterial({
        side: THREE.BackSide,
        vertexShader: `void main() { gl_Position = projectionMatrix * modelViewMatrix * vec4(position + normal * ${width.toFixed(5)}, 1.); }`,
        fragmentShader: `void main() { gl_FragColor = vec4(.03, .01, .13, 1.); }`,
      }),
    ),
  );
  return mesh;
}

function makeBall() {
  const streaks = `
    float around = noise(vec2(o.z * 9., 2.)) * .6 + noise(vec2(o.z * 23., 5.)) * .4;
    c = mix(c, vec3(1., .86, .45), smoothstep(.62, .64, around) * .9);
    c = mix(c, vec3(1., .26, .06), smoothstep(.40, .37, around) * .85);
    c = mix(c, vec3(.25, .02, .16), smoothstep(.016, .008, abs(around - .385)) + smoothstep(.012, .006, abs(around - .63)));
    float dash = noise(vec2(atan(o.y, o.x) * 3.2, floor(o.z * 9.)));
    c = mix(c, vec3(1.), smoothstep(.70, .74, dash) * smoothstep(.10, .05, abs(fract(o.z * 9.) - .5)) * .9);`;
  const ball = new THREE.Group(),
    tilted = new THREE.Group();
  const globe = outline(
    new THREE.Mesh(
      new THREE.SphereGeometry(1, 96, 64),
      painted("#ff8f1c", "#c7304a", { pattern: streaks }),
    ),
    0.034,
  );
  tilted.rotation.set(-0.95, 0.35, 0);
  tilted.add(globe);
  ball.add(tilted);
  ball.globe = globe;
  return ball;
}

const INKS = {
  wood: ["#ffd08a", "#c0705a"],
  "dark wood": ["#c8743a", "#9a4a55"],
  sponge: ["#ffe14a", "#e07a4a"],
  black: ["#2a2a68", "#4a3f8f"],
  handle: [
    "#ff9a4a",
    "#b0405a",
    {
      lift: 0.25,
      pattern: `c = mix(c, vec3(.62, .20, .12), smoothstep(.62, .66, noise(vec2(o.x * 900., o.y * 34.))) * .75);`,
    },
  ],
  band: ["#e0103f", "#8a2060"],
  red: [
    "#ff1638",
    "#a01468",
    {
      rims: 0,
      lift: 0.45,
      pattern: `
    vec2 u = o.xy * 12.5;
    float band = u.x * .8 + u.y * .55;
    c = mix(c, vec3(1., .40, .42), dots(smoothstep(.35, .95, band + .25) * .75, .8));
    c = mix(c, vec3(.78, .02, .30), dots(smoothstep(.05, -1.1, band) * .9, .8));
    float gleam = smoothstep(.012, .0, abs(band - .52) - .045) + smoothstep(.012, .0, abs(band - .66) - .014);
    c = mix(c, vec3(1., .82, .80), gleam * .9);
    float plate = max(abs(u.x) - .30, abs(u.y + .69) - .062);
    c = mix(c, vec3(.30, .0, .12), smoothstep(.008, .0, plate));
    c = mix(c, vec3(1.), smoothstep(.006, .0, abs(plate + .012) - .004));`,
    },
  ],
};
function makeRacket(only) {
  const holder = new THREE.Group(),
    racket = addRacket(holder, {
      paint: part => Object.assign(painted(...INKS[part]), { name: part }),
    });
  racket.rotation.y = -Math.PI / 2;
  racket.scale.setScalar(37.5);
  if (only) {
    // a flat, see-through colour copy that trails behind the swing
    const ink = new THREE.MeshBasicMaterial({
      color: only,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    racket.children
      .filter(part => part.material.name !== "red" && part.material.name !== "handle")
      .forEach(part => racket.remove(part));
    racket.children.forEach(part => {
      part.material = ink;
      part.renderOrder = -5;
    });
    Object.assign(holder, { ink, tint: only });
  } else
    racket.children
      .slice()
      .forEach(part => part.material.name !== "dark wood" && outline(part, 0.0011));
  return holder;
}

// Each drop is a flat square that the shader makes round.
function makeDrops() {
  const count = 2000,
    start = [],
    speed = [],
    look = [];
  for (let i = 0; i < count; i++) {
    const hanging = i < 260,
      near = i > count - 26;
    if (hanging) {
      start.push(random(-9, 9), random(-6, 6), random(-7, 4), 0);
      speed.push(random(-0.3, 0.3), random(-0.2, 0.4), 0);
      look.push(random(0.03, 0.12), Math.random(), 1);
      continue;
    }
    // Water leaves a spinning ball along the tangent. Five wet spots make five curved arms.
    const leaves = Math.random() ** 1.6 * 0.42;
    const angle = ((i % 5) / 5) * Math.PI * 2 + random(-0.22, 0.22) - leaves * 11;
    const out = random(1.2, 3.2),
      along = random(5.2, 11) * (near ? 0.55 : 1);
    start.push(Math.cos(angle), Math.sin(angle), random(-0.5, 0.5), leaves);
    speed.push(
      Math.cos(angle) * out + Math.sin(angle) * along,
      Math.sin(angle) * out - Math.cos(angle) * along,
      near ? random(9, 15) : random(-3.5, 4.5),
    );
    look.push(near ? random(0.14, 0.34) : 0.022 + 0.24 * Math.random() ** 7, Math.random(), 0);
  }
  const geometry = new THREE.InstancedBufferGeometry();
  geometry.setAttribute(
    "position",
    new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3),
  );
  geometry.setIndex([0, 1, 2, 0, 2, 3]);
  geometry.setAttribute("start", new THREE.InstancedBufferAttribute(new Float32Array(start), 4));
  geometry.setAttribute("speed", new THREE.InstancedBufferAttribute(new Float32Array(speed), 3));
  geometry.setAttribute("look", new THREE.InstancedBufferAttribute(new Float32Array(look), 3));
  geometry.instanceCount = count;
  const drops = new THREE.Mesh(
    geometry,
    new THREE.ShaderMaterial({
      defines: { PLAIN: 1 },
      uniforms: { ...shared, flight: { value: 0 } },
      transparent: true,
      depthWrite: false,
      vertexShader: `
      attribute vec4 start; attribute vec3 speed, look; uniform float flight, time;
      varying vec2 q, screen; varying float tint, soft, show;
      void main() {
        float age = flight - start.w, hanging = look.z;
        show = max(hanging, step(0., age));
        age = max(age, 0.);
        float slowed = (1. - exp(-1.5 * age)) / 1.5;
        vec3 p = start.xyz + speed * mix(slowed, flight * .5, hanging) + vec3(0., -.55 * age * age, 0.) * (1. - hanging);
        p += .05 * sin(time * .7 + look.y * 40. + vec3(0., 2., 4.));
        vec4 m = modelViewMatrix * vec4(p, 1.);
        vec2 way = (modelViewMatrix * vec4(speed, 0.)).xy;
        float pull = (1. - hanging) * exp(-3.4 * age) * min(length(way) * .42, 4.);
        vec2 a = normalize(way + 1e-4), b = vec2(-a.y, a.x);
        float wobble = 1. + .1 * sin(time * 2. + look.y * 30.);
        m.xy += (a * position.x * (1. + pull) * wobble + b * position.y / (1. + pull * .35) / wobble) * look.x;
        q = a * position.x + b * position.y; tint = look.y;
        soft = clamp(abs(m.z + 11.5) * .035 - .06, .03, .5);
        gl_Position = projectionMatrix * m;
        vec4 nearer = projectionMatrix * (m + vec4(0., 0., 2.2, 0.));   // keeps the racket from slicing drops in half
        gl_Position.z = nearer.z / nearer.w * gl_Position.w;
        screen = gl_Position.xy / gl_Position.w;
      }`,
      fragmentShader:
        SKY +
        `
      varying vec2 q, screen; varying float tint, soft, show;
      void main() {
        float r = length(q);
        if (r > 1. || show < .5) discard;
        vec2 seen = vec2(screen.x * aspect, screen.y) * .55 - q * (.35 + .9 * r * r);
        vec3 c = sky(seen) * 1.12;
        c = mix(c, c * vec3(.05, .16, .66), smoothstep(.62, .97, r) * smoothstep(-.9, .5, q.y));
        c += vec3(.35, .95, 1.) * smoothstep(.45, .95, r) * smoothstep(.1, -.9, q.y) * .85;
        float body = mix(.42, 1., smoothstep(.25, .9, r));
        if (tint > .93) c = mix(vec3(1., .50, .05), vec3(1., .85, .4), smoothstep(.3, -.9, q.y));
        if (tint < .05) c = mix(vec3(1., .12, .55), vec3(1., .6, .8), smoothstep(.3, -.9, q.y));
        float shine = max(smoothstep(.27, .20, length((q - vec2(-.34, .42)) * vec2(1., 1.45))), smoothstep(.10, .06, length(q - vec2(.36, -.44))) * .9);
        c = mix(c, vec3(.03, .02, .30), smoothstep(.87, .90, r) * step(soft, .12));
        c = mix(c, vec3(1.), shine);
        gl_FragColor = vec4(c, max(body, shine) * smoothstep(1., 1. - soft, r) * mix(1., .55, smoothstep(.1, .5, soft)) * mix(.55, 1., burst));
      }`,
    }),
  );
  drops.frustumCulled = false;
  return drops;
}

// A band of water that grows along a curve
function makeWave(points, width, seed) {
  const curve = new THREE.CatmullRomCurve3(points.map(p => V(...p)));
  const along = 220,
    across = 10,
    positions = [],
    sides = [],
    uvs = [],
    index = [];
  for (let i = 0; i <= along; i++) {
    const u = i / along,
      centre = curve.getPointAt(u),
      forward = curve.getTangentAt(u);
    const twist = Math.sin(u * 7 + seed) * 0.7;
    const side = V(-forward.y, forward.x, twist).normalize();
    for (let j = 0; j <= across; j++) {
      const v = (j / across) * 2 - 1;
      positions.push(centre.x, centre.y, centre.z - 0.35 * v * v);
      sides.push(side.x * v * width, side.y * v * width, side.z * v * width);
      uvs.push(u, v);
      if (i < along && j < across) {
        const a = i * (across + 1) + j,
          b = a + across + 1;
        index.push(a, b, a + 1, b, b + 1, a + 1);
      }
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute("side", new THREE.Float32BufferAttribute(sides, 3));
  geometry.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
  geometry.setIndex(index);
  const wave = new THREE.Mesh(
    geometry,
    new THREE.ShaderMaterial({
      uniforms: { ...shared, head: { value: 0 }, fade: { value: 0 }, seed: { value: seed } },
      transparent: true,
      side: THREE.DoubleSide,
      depthWrite: false,
      vertexShader: `attribute vec3 side; uniform float head, time, seed; varying vec2 s; varying float body;
      void main() {
        s = uv;
        float behind = head - uv.x;
        body = smoothstep(0., .16, behind) * smoothstep(0., .22, uv.x);
        vec3 p = position + side * body * (1. + .18 * sin(uv.x * 26. - time * 1.5 + seed));
        gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.);
      }`,
      fragmentShader:
        PRINT +
        `uniform float head, fade, seed; varying vec2 s; varying float body;
      void main() {
        if (s.x > head) discard;
        float flow = s.x * 9. - time * .35 + seed;
        float bend = (noise(vec2(flow * 1.3, s.y * 1.5)) - .5) * 1.1;
        float lines = sin((s.y + bend) * 13.);
        vec3 c = mix(vec3(.03, .07, .62), vec3(.0, .40, 1.), dots(smoothstep(-.75, .1, lines), .8));
        c = mix(c, vec3(.08, .86, 1.), smoothstep(.45, .50, lines));
        c = mix(c, vec3(.03, .02, .30), smoothstep(.10, .05, abs(lines + .86)));
        c = mix(c, vec3(1., .12, .62), dots(smoothstep(.35, .95, -s.y) * .55, .8) * step(lines, .4));
        float foam = abs(s.y) + (clouds(vec2(flow * 5., s.y * 4.)) - .5) * .75;
        c = mix(c, vec3(.55, .95, 1.), smoothstep(.80, .83, foam) * .9);
        c = mix(c, vec3(1.), smoothstep(.95, .96, foam));
        c = mix(c, vec3(.03, .02, .30), smoothstep(1.03, 1.045, foam));
        float hole = clouds(vec2(flow * 2.2, s.y * 2.6 + 5.));
        float edge = smoothstep(1.12, 1.06, foam);
        float gone = smoothstep(fade - .05, fade, hole + .12);
        if (edge * gone < .02) discard;
        gl_FragColor = vec4(c, edge * gone * .97);
      }`,
    }),
  );
  wave.frustumCulled = false;
  return wave;
}

const FINISH = {
  uniforms: {
    tDiffuse: { value: null },
    impact: { value: 0 },
    centre: { value: new THREE.Vector2(0.5, 0.6) },
    aspect: shared.aspect,
  },
  vertexShader: `varying vec2 p; void main() { p = uv; gl_Position = vec4(position.xy, 0., 1.); }`,
  fragmentShader:
    NOISE +
    `uniform sampler2D tDiffuse; uniform float impact, aspect; uniform vec2 centre; varying vec2 p;
    void main() {
      vec2 off = (p - centre) * vec2(aspect, 1.);
      float away = smoothstep(.30, 1.15, length(off));
      off = (p - centre) * (.0012 + .0075 * away * away);
      vec3 c = vec3(texture2D(tDiffuse, p + off).r, texture2D(tDiffuse, p).g, texture2D(tDiffuse, p - off).b);
      c *= 1. - .05 * noise(gl_FragCoord.xy * .55);
      if (impact > 0.) {
        vec2 q = (p - centre) * vec2(aspect, 1.);
        float far = length(q);
        vec2 way = q / max(far, .001);
        float ink = step(.33, dot(c, vec3(.02, .75, .23)));
        float line = step(.60, noise(way * 34. + 50.) + smoothstep(.2, 1.1, far) * .22);
        c = vec3(ink * (1. - line * step(.32, far)));
      }
      gl_FragColor = vec4(c, 1.);
    }`,
};

export function startOpening(canvas, { skip = false, onStage = () => {} } = {}) {
  THREE.ColorManagement.enabled = false;
  const renderer = new THREE.WebGLRenderer({ canvas, powerPreference: "high-performance" });
  renderer.outputColorSpace = THREE.LinearSRGBColorSpace;
  const scene = new THREE.Scene(),
    camera = new THREE.PerspectiveCamera(38, 1, 0.1, 80);
  const target = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, samples: 2 });
  const composer = new EffectComposer(renderer, target);
  const bloom = new UnrealBloomPass(new THREE.Vector2(1, 1), 0.12, 0.45, 0.95),
    finish = new ShaderPass(FINISH);
  composer.addPass(new RenderPass(scene, camera));
  composer.addPass(bloom);
  composer.addPass(finish);

  const sky = background(),
    ball = makeBall(),
    racket = makeRacket(),
    drops = makeDrops(),
    ghosts = ["#00e5ff", "#ff0a8a", "#ffd400"].map(makeRacket);
  const waves = [
    makeWave(
      [
        [-11, -9, 0],
        [-6.5, -5.2, -1.5],
        [-4.5, -1.2, -3],
        [-2.6, 2.4, -3.2],
        [0.8, 3.6, -2.4],
        [3.6, 1.7, -1],
        [3.7, -1.5, 0.4],
        [1.1, -3.4, 1.8],
        [-3, -3.9, 3.2],
        [-8, -1.6, 3.6],
      ],
      0.95,
      1,
    ),
    makeWave(
      [
        [-9, -10, -2],
        [-5, -5, -3],
        [-3.4, 0.6, -4],
        [-0.6, 4.1, -4],
        [4.2, 4, -3],
        [6.6, 0.4, -1.6],
        [5.2, -3.6, -0.6],
        [0, -5.2, 0.5],
        [-6, -5.5, 1],
      ],
      0.7,
      4,
    ),
    makeWave(
      [
        [-0.9, -0.5, 1.2],
        [-0.8, 1.2, 1.3],
        [0.9, 1.6, 1.2],
        [2.1, 0.2, 1],
        [1.5, -1.8, 1.2],
        [-0.8, -2.5, 2.6],
        [-3.4, -1.6, 3.6],
        [-4.6, 1.8, 4.2],
        [-2.6, 5, 2.6],
        [3, 7, 0],
      ],
      0.4,
      8,
    ),
  ];
  sky.renderOrder = -10;
  waves.forEach((wave, i) => (wave.renderOrder = i === 1 ? -1 : 2));
  drops.renderOrder = 3;
  scene.add(sky, ball, racket, drops, ...waves, ...ghosts);

  const facing = V(0.78, 0.12, 0.62).normalize();
  const held = new THREE.Quaternion()
    .setFromUnitVectors(V(0, 0, 1), facing)
    .multiply(new THREE.Quaternion().setFromAxisAngle(V(0, 0, 1), -0.62));
  const touch = facing
    .clone()
    .multiplyScalar(-1.18)
    .add(V(-0.35, -0.85, 0.2));

  let clock = skip ? END : 0,
    last = 0,
    still = 0,
    stage = "",
    visible = true,
    sharpness = 1.8,
    slow = 0;
  const pointer = { x: 0, y: 0 },
    view = { x: 0, y: 0 };

  function size() {
    const { clientWidth: width, clientHeight: height } = canvas,
      ratio = Math.min(devicePixelRatio, sharpness);
    shared.cell.value = Math.max(5, (height * ratio) / 150);
    renderer.setPixelRatio(ratio);
    composer.setPixelRatio(ratio);
    renderer.setSize(width, height, false);
    composer.setSize(width, height);
    camera.aspect = shared.aspect.value = width / height;
  }

  function draw(now) {
    requestAnimationFrame(draw);
    const passed = (now - last) / 1000,
      step = Math.min(passed, 0.05);
    last = now;
    if (!visible || scrollY > innerHeight * 1.05 || renderer.getContext().isContextLost()) return;
    paint(step);
    if (passed < 0.1) slow = Math.max(0, slow + (step > 0.02 ? 1 : -0.5)); // longer gaps mean the page was hidden
    if (slow > 12 && sharpness > 0.8) {
      sharpness -= 0.2;
      slow = 0;
      size();
    } // a slower computer gets a softer picture, not a jerky one
  }

  function paint(step) {
    clock += step;
    if (clock > END) still += step;
    const before = clamp(clock / CONTACT),
      after = Math.max(0, clock - CONTACT - FREEZE);
    const frozen = clock >= CONTACT && after === 0;
    const scrolled = clamp(scrollY / innerHeight);
    const flight =
      after === 0
        ? 0
        : 0.95 * (1 - Math.exp(-after * 1.9)) + 0.16 * (1 - Math.exp(-after / 18)) + scrolled * 0.5;

    shared.time.value = clock;
    shared.burst.value = clamp(after * 5 + (frozen ? 0.6 : 0));
    drops.material.uniforms.flight.value = flight;
    finish.uniforms.impact.value = frozen ? 1 : 0;

    const swing = before ** 3,
      follow = 1 - Math.exp(-after * 2.6);
    function hold(thing, swing) {
      thing.quaternion
        .copy(held)
        .multiply(
          new THREE.Quaternion().setFromAxisAngle(V(1, 0, 0), (1 - swing) * 0.9 - follow * 0.12),
        );
      thing.position
        .copy(touch)
        .add(V(-9, -8, 4).multiplyScalar(1 - swing))
        .add(V(-0.5, 1.0, -0.7).multiplyScalar(follow + scrolled * 0.6));
    }
    hold(racket, swing);
    ghosts.forEach((ghost, i) => {
      const lag = (i + 1) * 0.045 * (after ? Math.exp(-after * 5) : 1);
      hold(ghost, clamp(before - lag) ** 3);
      const glow = 0.55 * clamp((before - 0.45) * 4) * Math.exp(-after * 7);
      ghost.ink.color.set(ghost.tint).multiplyScalar(glow);
      ghost.visible = glow > 0.02;
    });
    ball.position.set(
      5.5 * (1 - before) ** 1.4 + 0.25 * follow + scrolled * 1.2,
      1.4 * (1 - before) ** 1.4 + scrolled * 0.3,
      0,
    );
    ball.globe.rotation.z = before * 1.5 - flight * 11 - still * 0.25;
    drops.position.copy(ball.position).multiplyScalar(after ? 0.4 : 0);

    waves[0].material.uniforms.head.value = 0.36 * swing + 0.72 * (1 - Math.exp(-after * 2));
    waves[1].material.uniforms.head.value = 0.24 * swing + 0.86 * (1 - Math.exp(-after * 1.5));
    waves[2].material.uniforms.head.value = 1.02 * (1 - Math.exp(-after * 1.9));
    waves.forEach(
      (wave, i) =>
        (wave.material.uniforms.fade.value =
          0.72 * ease(clamp((after - 0.8 - i * 0.12) / 2)) + scrolled * 0.4),
    );

    view.x += (pointer.x - view.x) * 0.05;
    view.y += (pointer.y - view.y) * 0.05;
    const shake = Math.exp(-after * 9) * (after ? 0.22 : 0),
      pull = 1 - Math.exp(-after * 1.3);
    camera.position.set(
      1.6 * (1 - before) + view.x * 0.9 + shake * Math.sin(clock * 90),
      view.y * 0.5 + shake * Math.cos(clock * 77),
      12.5 - 3.2 * ease(before) + 2.9 * pull,
    );
    camera.lookAt(0.2 * pull, -1.15 * pull, 0);
    camera.updateProjectionMatrix();
    composer.render(step);

    const next = clock < CONTACT ? "swing" : clock < 2.5 ? "burst" : clock < END ? "title" : "done";
    if (next !== stage) onStage((stage = next));
  }

  addEventListener("pointermove", e => {
    pointer.x = (e.clientX / innerWidth) * 2 - 1;
    pointer.y = 1 - (e.clientY / innerHeight) * 2;
  });
  new IntersectionObserver(([entry]) => (visible = entry.isIntersecting)).observe(canvas);
  new ResizeObserver(size).observe(canvas);
  size();
  THREE.ColorManagement.enabled = true; // only this painted scene mixes its colours by hand
  requestAnimationFrame(now => {
    last = now;
    draw(now);
  });
  return {
    replay() {
      clock = still = 0;
      stage = "";
    },
    skip() {
      clock = Math.max(clock, END);
    },
    show(time) {
      clock = time;
      paint(0);
    },
    scene,
  };
}
