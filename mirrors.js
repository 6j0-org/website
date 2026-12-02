// The 6j0.org background: a wall of 3D mirror facets.
//
// A grid of points drifts slowly around their homes and bobs in depth; each
// triangle of neighbouring points is a flat, polished-metal mirror. A cube
// camera at the wall captures what the mirrors face (a dark, slowly shifting
// sky and a copy of the logo floating in front of the wall) into a reflection
// map every frame, so a facet shows a mirrored piece of the logo when it tilts
// into line with it. The visible logo stays the crisp HTML text; its 3D copy
// is on a layer only the cube camera renders.
//
// Bundled with esbuild (npm run build) into dist/mirrors.min.js.

import {
  AdditiveBlending,
  BackSide,
  BufferAttribute,
  BufferGeometry,
  CanvasTexture,
  Color,
  CubeCamera,
  DoubleSide,
  HalfFloatType,
  LineBasicMaterial,
  LineSegments,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  PerspectiveCamera,
  PlaneGeometry,
  PointLight,
  Points,
  PointsMaterial,
  ACESFilmicToneMapping,
  Scene,
  ShaderMaterial,
  SphereGeometry,
  SRGBColorSpace,
  WebGLCubeRenderTarget,
  WebGLRenderer,
} from "three";

const LOGO_LAYER = 1; // seen by the cube camera only
const CAM_Z = 10;
const FOV = 45;
const LOGO_Z = 4; // how far in front of the wall the logo's copy floats

const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
// Plain silver mirrors by default, so the only colour is the logo and its
// reflections. ?tint brings back the coloured sky and tinted mirrors.
const tinted = new URLSearchParams(location.search).has("tint");
const canvas = document.getElementById("field");
const logoEl = document.getElementById("logo");

let renderer;
try {
  renderer = new WebGLRenderer({ canvas, antialias: true, powerPreference: "high-performance" });
} catch (e) {
  // No WebGL: hide the canvas and let the CSS aurora carry the background.
  canvas.style.display = "none";
  throw e;
}
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
renderer.outputColorSpace = SRGBColorSpace;
renderer.toneMapping = ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.0;

const scene = new Scene();
scene.background = new Color(tinted ? 0x05030c : 0x050505);

const camera = new PerspectiveCamera(FOV, 1, 0.1, 100);
camera.position.set(0, 0, CAM_Z);

/* ---------- What the mirrors see ---------- */

// A big inside-out sphere: a dark sky with slowly orbiting glows (faint grey,
// so the mirrors sit near black, or coloured with ?tint), drawn in a shader so
// it costs nothing to animate.
const skyMat = new ShaderMaterial({
  side: BackSide,
  depthWrite: false,
  uniforms: { uTime: { value: 0 }, uTint: { value: tinted ? 1 : 0 } },
  vertexShader: /* glsl */ `
    varying vec3 vDir;
    void main() {
      vDir = normalize(position);
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: /* glsl */ `
    uniform float uTime;
    uniform float uTint;
    varying vec3 vDir;
    vec3 glow(vec3 d, vec3 dir, vec3 col, float tight) {
      return col * pow(max(dot(d, normalize(dir)), 0.0), tight);
    }
    void main() {
      vec3 d = normalize(vDir);
      float t = uTime * 0.07;
      // Each glow's colour, or a faint grey without ?tint so the facets sit near
      // black and the logo's reflections stand out.
      vec3 c1 = mix(vec3(0.1), vec3(0.0, 0.9, 1.0), uTint);
      vec3 c2 = mix(vec3(0.07), vec3(0.48, 0.18, 0.97), uTint);
      vec3 c3 = mix(vec3(0.08), vec3(0.95, 0.03, 0.64), uTint);
      vec3 c4 = mix(vec3(0.12), vec3(0.24, 1.0, 0.71), uTint);
      vec3 c = mix(vec3(0.004), vec3(0.012, 0.008, 0.03), uTint);
      c += glow(d, vec3(sin(t), cos(t * 0.8), 0.6), c1, 6.0) * 0.55;
      c += glow(d, vec3(cos(t * 1.1 + 2.0), sin(t * 0.7), 0.4), c2, 5.0) * 0.6;
      c += glow(d, vec3(sin(t * 0.9 + 4.0), sin(t * 1.3 + 1.0), 0.8), c3, 7.0) * 0.5;
      c += glow(d, vec3(cos(t * 0.6 + 5.0), cos(t + 3.0), -0.5), c4, 8.0) * 0.35;
      gl_FragColor = vec4(c, 1.0);
    }
  `,
});
const sky = new Mesh(new SphereGeometry(40, 48, 24), skyMat);
scene.add(sky);

// The logo's copy, drawn to a canvas with the page's font and gradient.
async function makeLogoTexture() {
  try {
    await document.fonts.load('400 200px "Montserrat Alternates"');
  } catch (e) {
    /* fall back to whatever the browser has */
  }
  const c = document.createElement("canvas");
  c.width = 2048;
  c.height = 640;
  const g = c.getContext("2d");
  g.font = '400 300px "Montserrat Alternates", sans-serif';
  g.textBaseline = "alphabetic";
  const w1 = g.measureText("6j0.").width;
  const w2 = g.measureText("6jo").width;
  const total = w1 + w2;
  const x0 = (c.width - total) / 2;
  const base = 400;

  const grad = g.createLinearGradient(x0, 0, x0 + total, 0);
  grad.addColorStop(0, "#00e5ff");
  grad.addColorStop(0.35, "#7b2ff7");
  grad.addColorStop(0.6, "#f107a3");
  grad.addColorStop(0.85, "#3dffb5");
  grad.addColorStop(1, "#00e5ff");
  g.fillStyle = grad;
  g.shadowColor = "rgba(160, 120, 255, 0.9)";
  g.shadowBlur = 40;

  g.fillText("6j0.", x0, base);
  // "6jo" turned 180 degrees about its own centre, as on the page.
  const cx = x0 + w1 + w2 / 2;
  const cy = base - 105; // roughly the x-height middle
  g.save();
  g.translate(cx, cy);
  g.rotate(Math.PI);
  g.fillText("6jo", -w2 / 2, base - cy);
  g.restore();

  const tex = new CanvasTexture(c);
  tex.colorSpace = SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

const logoMat = new MeshBasicMaterial({
  transparent: true,
  side: DoubleSide,
  depthWrite: false,
  blending: AdditiveBlending,
  color: new Color(1.6, 1.6, 1.6), // a little over 1 so it reads brightly in the mirrors
});
const logoPlane = new Mesh(new PlaneGeometry(1, 640 / 2048), logoMat);
logoPlane.position.z = LOGO_Z;
logoPlane.layers.set(LOGO_LAYER);
scene.add(logoPlane);
makeLogoTexture().then((tex) => {
  logoMat.map = tex;
  logoMat.needsUpdate = true;
});

const cubeRT = new WebGLCubeRenderTarget(512, { type: HalfFloatType });
const cubeCam = new CubeCamera(0.1, 100, cubeRT);
cubeCam.children.forEach((c) => c.layers.enable(LOGO_LAYER));
cubeCam.position.set(0, 0, 0);
scene.add(cubeCam);

/* ---------- The mirror wall ---------- */

const mirrorMat = new MeshStandardMaterial({
  color: 0xffffff,
  metalness: 1,
  roughness: 0.02,
  envMap: cubeRT.texture,
  envMapIntensity: 1.1,
  flatShading: true,
  vertexColors: true,
});

const edgeMat = new LineBasicMaterial({ color: tinted ? 0xbfe2ff : 0xd8d8d8, transparent: true, opacity: 0.14 });
const dotMat = new PointsMaterial({
  color: tinted ? 0xdff0ff : 0xf0f0f0,
  size: 0.06,
  transparent: true,
  opacity: 0.8,
  depthWrite: false,
  blending: AdditiveBlending,
});

let verts = [];
let tris = [];
let wall, edges, dots;
let spacing = 1;

// Tints so neighbouring mirrors are not all identical silver (?tint only).
const tints = !tinted ? [[1, 1, 1]] : [
  [1.0, 1.0, 1.0],
  [0.85, 0.95, 1.05],
  [0.95, 0.85, 1.05],
  [1.0, 0.9, 1.0],
  [0.85, 1.0, 0.98],
];

function visibleSize() {
  const h = 2 * CAM_Z * Math.tan((FOV * Math.PI) / 360);
  return { w: h * camera.aspect, h };
}

function buildWall() {
  if (wall) {
    scene.remove(wall, edges, dots);
    wall.geometry.dispose();
    edges.geometry.dispose();
    dots.geometry.dispose();
  }
  const { w, h } = visibleSize();
  spacing = Math.max(w, h) / 10;
  const rowH = spacing * 0.866;
  const cols = Math.ceil((w * 1.3) / spacing) + 2;
  const rows = Math.ceil((h * 1.3) / rowH) + 2;
  const x0 = -(cols - 1) * spacing * 0.5;
  const y0 = -(rows - 1) * rowH * 0.5;

  verts = [];
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      verts.push({
        ax: x0 + c * spacing + (r % 2 ? spacing / 2 : 0) + (Math.random() - 0.5) * spacing * 0.3,
        ay: y0 + r * rowH + (Math.random() - 0.5) * spacing * 0.3,
        p1: Math.random() * 6.283,
        p2: Math.random() * 6.283,
        p3: Math.random() * 6.283,
        s1: 0.1 + Math.random() * 0.15,
        s2: 0.1 + Math.random() * 0.15,
        s3: 0.15 + Math.random() * 0.25,
        x: 0,
        y: 0,
        z: 0,
      });
    }
  }
  const at = (r, c) => r * cols + c;
  tris = [];
  for (let r = 0; r < rows - 1; r++) {
    for (let c = 0; c < cols - 1; c++) {
      // Counter-clockwise as seen from the camera (rows go up in y), so the
      // facets face it; clockwise ones would be culled as back faces.
      const pair =
        r % 2 === 0
          ? [
              [at(r, c), at(r, c + 1), at(r + 1, c)],
              [at(r, c + 1), at(r + 1, c + 1), at(r + 1, c)],
            ]
          : [
              [at(r, c), at(r + 1, c + 1), at(r + 1, c)],
              [at(r, c), at(r, c + 1), at(r + 1, c + 1)],
            ];
      for (const v of pair) {
        tris.push({ v, tint: tints[(Math.random() * tints.length) | 0], flash: 0 });
      }
    }
  }

  // Non-indexed, so every facet has its own normal (flat mirrors).
  const g = new BufferGeometry();
  g.setAttribute("position", new BufferAttribute(new Float32Array(tris.length * 9), 3));
  g.setAttribute("color", new BufferAttribute(new Float32Array(tris.length * 9), 3));
  wall = new Mesh(g, mirrorMat);

  const eg = new BufferGeometry();
  eg.setAttribute("position", new BufferAttribute(new Float32Array(tris.length * 18), 3));
  edges = new LineSegments(eg, edgeMat);

  const dg = new BufferGeometry();
  dg.setAttribute("position", new BufferAttribute(new Float32Array(verts.length * 3), 3));
  dots = new Points(dg, dotMat);

  scene.add(wall, edges, dots);
}

function updateWall(t) {
  const amp = spacing * 0.2;
  const depth = spacing * 0.35;
  for (const v of verts) {
    v.x = v.ax + Math.cos(t * v.s1 + v.p1) * amp;
    v.y = v.ay + Math.sin(t * v.s2 + v.p2) * amp;
    v.z = Math.sin(t * v.s3 + v.p3) * depth;
  }

  if (!reduced && Math.random() < 0.03) tris[(Math.random() * tris.length) | 0].flash = 1;

  const pos = wall.geometry.attributes.position.array;
  const col = wall.geometry.attributes.color.array;
  const epos = edges.geometry.attributes.position.array;
  let i = 0;
  let e = 0;
  for (const tri of tris) {
    tri.flash *= 0.93;
    const k = 1 + tri.flash * 1.5;
    for (let j = 0; j < 3; j++) {
      const v = verts[tri.v[j]];
      pos[i] = v.x;
      pos[i + 1] = v.y;
      pos[i + 2] = v.z;
      col[i] = tri.tint[0] * k;
      col[i + 1] = tri.tint[1] * k;
      col[i + 2] = tri.tint[2] * k;
      i += 3;
      const w = verts[tri.v[(j + 1) % 3]];
      epos[e++] = v.x;
      epos[e++] = v.y;
      epos[e++] = v.z + 0.002;
      epos[e++] = w.x;
      epos[e++] = w.y;
      epos[e++] = w.z + 0.002;
    }
  }
  wall.geometry.attributes.position.needsUpdate = true;
  wall.geometry.attributes.color.needsUpdate = true;
  wall.geometry.computeVertexNormals();
  wall.geometry.computeBoundingSphere();
  edges.geometry.attributes.position.needsUpdate = true;

  const dpos = dots.geometry.attributes.position.array;
  let d = 0;
  for (const v of verts) {
    dpos[d++] = v.x;
    dpos[d++] = v.y;
    dpos[d++] = v.z + 0.004;
  }
  dots.geometry.attributes.position.needsUpdate = true;
}

/* ---------- Light and cursor ---------- */

// A light that follows the cursor (or wanders on its own) puts moving glints on the mirrors.
const light = new PointLight(0xffffff, 60, 0, 2);
light.position.set(0, 0, 5);
scene.add(light);

const pointer = { x: 0, y: 0, active: false };
window.addEventListener("pointermove", (ev) => {
  pointer.x = (ev.clientX / window.innerWidth) * 2 - 1;
  pointer.y = -(ev.clientY / window.innerHeight) * 2 + 1;
  pointer.active = true;
});
document.addEventListener("mouseout", (ev) => {
  if (!ev.relatedTarget) pointer.active = false;
});

/* ---------- Layout ---------- */

// Put the logo's copy where its reflection in a flat wall would sit behind the
// HTML logo, but larger, so tilting mirrors scatter pieces of it around.
function placeLogo() {
  const r = logoEl.getBoundingClientRect();
  const { w, h } = visibleSize();
  const cx = ((r.left + r.width / 2) / window.innerWidth - 0.5) * w;
  const cy = -((r.top + r.height / 2) / window.innerHeight - 0.5) * h;
  const width = (r.width / window.innerWidth) * w;
  // A facet at the wall reflects the direction (x, y, CAM_Z) back toward the
  // viewer, which meets the plane z = LOGO_Z at (x, y) * LOGO_Z / CAM_Z.
  const s = LOGO_Z / CAM_Z;
  logoPlane.position.set(cx * s, cy * s, LOGO_Z);
  // Negative x so the reflection reads mirror-reversed, as a real one would.
  const k = width * s * 2.2;
  logoPlane.scale.set(-k, k, k);
}

function resize() {
  const W = window.innerWidth;
  const H = window.innerHeight;
  renderer.setSize(W, H, false);
  camera.aspect = W / H;
  camera.updateProjectionMatrix();
  buildWall();
  placeLogo();
}

/* ---------- Loop ---------- */

const lightTarget = { x: 0, y: 0 };
function render(now) {
  const t = now / 1000;
  skyMat.uniforms.uTime.value = t;
  updateWall(t);

  const { w, h } = visibleSize();
  const tx = pointer.active ? pointer.x * w * 0.5 : Math.sin(t * 0.11) * w * 0.35;
  const ty = pointer.active ? pointer.y * h * 0.5 : Math.sin(t * 0.17 + 1.3) * h * 0.35;
  lightTarget.x += (tx - lightTarget.x) * 0.05;
  lightTarget.y += (ty - lightTarget.y) * 0.05;
  light.position.set(lightTarget.x, lightTarget.y, 3);

  // A touch of parallax: the camera leans toward the cursor.
  const px = pointer.active ? pointer.x : Math.sin(t * 0.05) * 0.3;
  const py = pointer.active ? pointer.y : Math.cos(t * 0.04) * 0.2;
  camera.position.x += (px * 0.8 - camera.position.x) * 0.03;
  camera.position.y += (py * 0.5 - camera.position.y) * 0.03;
  camera.lookAt(0, 0, 0);

  // Capture what the mirrors face, without the mirrors themselves.
  wall.visible = edges.visible = dots.visible = false;
  cubeCam.update(renderer, scene);
  wall.visible = edges.visible = dots.visible = true;

  renderer.render(scene, camera);
}

resize();
window.addEventListener("resize", () => {
  resize();
  if (reduced) render(40000);
});
document.fonts.ready.then(placeLogo);

if (reduced) {
  render(40000);
  // The logo texture arrives asynchronously; draw once more when it has.
  document.fonts.ready.then(() => setTimeout(() => render(40000), 100));
} else {
  renderer.setAnimationLoop(render);
}
