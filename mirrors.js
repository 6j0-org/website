// The 6j0.org background: a wall of 3D mirror facets that reflect the page.
//
// A grid of points drifts slowly around their homes and bobs in depth; each
// triangle of neighbouring points is a flat mirror. Everything in front of the
// wall (the logo, the tagline, and the chat, as they are on screen right now)
// is redrawn into an offscreen canvas that hangs in front of the wall. The
// mirror shader traces each pixel's reflected ray: where it meets that canvas
// it shows what is drawn there, and elsewhere a dark sky computed from the
// ray's direction. So facets that tilt into line show sharp, mirror-reversed
// pieces of the page, with true mirror parallax. The visible page stays the
// crisp HTML; the canvas copy exists only in reflections.
//
// Bundled with esbuild (npm run build) into dist/mirrors.min.js.

import {
  ACESFilmicToneMapping,
  AdditiveBlending,
  BufferAttribute,
  BufferGeometry,
  CanvasTexture,
  Color,
  LineBasicMaterial,
  LineSegments,
  Mesh,
  PerspectiveCamera,
  Points,
  PointsMaterial,
  Scene,
  ShaderMaterial,
  SRGBColorSpace,
  Vector2,
  Vector3,
  WebGLRenderer,
} from "three";

const CAM_Z = 10;
const FOV = 45;
const COPY_Z = 4; // how far in front of the wall the page's copy hangs
const REFLECT_SCALE = 1.5; // the copy's reflection in a flat wall, relative to the page

const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
// Plain silver mirrors by default, so the only colour is the logo and its
// reflections. ?tint brings back the coloured sky and tinted mirrors.
const tinted = new URLSearchParams(location.search).has("tint");
const canvas = document.getElementById("field");
const main = document.querySelector("main");
const logoEl = document.getElementById("logo");
const chatEl = document.querySelector(".chat");

let renderer;
try {
  renderer = new WebGLRenderer({ canvas, antialias: true, powerPreference: "high-performance" });
} catch (e) {
  // No WebGL: hide the canvas and let the CSS fallback carry the background.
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

function visibleSize() {
  const h = 2 * CAM_Z * Math.tan((FOV * Math.PI) / 360);
  return { w: h * camera.aspect, h };
}

/* ---------- The page's copy ---------- */

const copy = document.createElement("canvas");
const cctx = copy.getContext("2d");
let copyTex = null;
let copyScale = 1;
let copyDirty = true;
const logEl = document.getElementById("chat-log");
logEl.addEventListener("scroll", () => { copyDirty = true; }, { passive: true });

const fontOf = (cs) => `${cs.fontStyle} ${cs.fontWeight} ${cs.fontSize} ${cs.fontFamily}`;
const range = document.createRange();

// Draws every word under `root` where it sits on screen, in its own font and colour.
function drawText(root) {
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    const cs = getComputedStyle(node.parentElement);
    cctx.font = fontOf(cs);
    cctx.fillStyle = cs.color;
    cctx.letterSpacing = cs.letterSpacing === "normal" ? "0px" : cs.letterSpacing;
    for (const m of node.data.matchAll(/\S+/g)) {
      range.setStart(node, m.index);
      range.setEnd(node, m.index + m[0].length);
      const r = range.getClientRects()[0];
      if (r) cctx.fillText(m[0], r.left, r.top + r.height / 2);
    }
  }
}

function drawCopy(now) {
  cctx.setTransform(1, 0, 0, 1, 0, 0);
  cctx.clearRect(0, 0, copy.width, copy.height);
  cctx.setTransform(copyScale, 0, 0, copyScale, 0, 0);
  cctx.textBaseline = "middle";
  cctx.textAlign = "left";

  // The logo, with its glow and gradient, fading in as the page's does.
  const t1 = logoEl.querySelector(":scope > .title1");
  const t2 = logoEl.querySelector(":scope > .title2");
  const lr = logoEl.getBoundingClientRect();
  const r1 = t1.getBoundingClientRect();
  const r2 = t2.getBoundingClientRect();
  cctx.globalAlpha = parseFloat(getComputedStyle(logoEl).opacity) || 0;

  const gx = lr.left + lr.width / 2;
  const gy = lr.top + lr.height / 2;
  const glow = cctx.createRadialGradient(gx, gy, 0, gx, gy, lr.width * 0.6);
  glow.addColorStop(0, "rgba(123, 47, 247, 0.12)");
  glow.addColorStop(1, "rgba(123, 47, 247, 0)");
  cctx.fillStyle = glow;
  cctx.fillRect(lr.left - lr.width * 0.2, lr.top - lr.height, lr.width * 1.4, lr.height * 3);

  const grad = cctx.createLinearGradient(r1.left, 0, r2.right, 0);
  grad.addColorStop(0, "#00e5ff");
  grad.addColorStop(0.35, "#7b2ff7");
  grad.addColorStop(0.6, "#f107a3");
  grad.addColorStop(0.85, "#3dffb5");
  grad.addColorStop(1, "#00e5ff");
  cctx.font = fontOf(getComputedStyle(t1));
  cctx.letterSpacing = "0px";
  cctx.fillStyle = grad;
  cctx.shadowColor = "rgba(160, 120, 255, 0.8)";
  cctx.shadowBlur = 16;
  cctx.fillText(t1.textContent, r1.left, r1.top + r1.height / 2);
  // "6jo" is turned 180 degrees about its own centre, as on the page.
  cctx.save();
  cctx.translate(r2.left + r2.width / 2, r2.top + r2.height / 2);
  cctx.rotate(Math.PI);
  cctx.textAlign = "center";
  cctx.fillText(t2.textContent, 0, 0);
  cctx.restore();
  cctx.shadowBlur = 0;

  // The tagline and the chat, each at its own current opacity.
  cctx.globalAlpha = 1;
  drawText(document.getElementById("spoken"));
  cctx.globalAlpha = parseFloat(getComputedStyle(chatEl).opacity) || 0;
  // Only the part of the log that is scrolled into view.
  const lr2 = logEl.getBoundingClientRect();
  cctx.save();
  cctx.beginPath();
  cctx.rect(lr2.left, lr2.top, lr2.width, lr2.height);
  cctx.clip();
  drawText(logEl);
  cctx.restore();
  drawText(document.getElementById("echo"));

  // The blinking underscore, in step with the page's 1.05 s blink.
  const cur = document.querySelector("#echo .cursor");
  if (cur && Math.floor(now / 525) % 2 === 0) {
    const r = cur.getBoundingClientRect();
    const cs = getComputedStyle(cur);
    const thick = parseFloat(cs.fontSize) * 0.14;
    cctx.fillStyle = "rgba(240, 240, 240, 0.9)";
    cctx.fillRect(r.left, r.bottom - thick, r.width, thick);
  }
  cctx.globalAlpha = 1;
}

function sizeCopy() {
  copyScale = Math.min(2, window.devicePixelRatio || 1, 2048 / window.innerWidth, 2048 / window.innerHeight);
  copy.width = Math.round(window.innerWidth * copyScale);
  copy.height = Math.round(window.innerHeight * copyScale);
  if (copyTex) copyTex.dispose();
  copyTex = new CanvasTexture(copy);
  copyTex.colorSpace = SRGBColorSpace;
  copyTex.anisotropy = renderer.capabilities.getMaxAnisotropy();
  copyDirty = true;
}

// Redraw the copy when the page's text changes (typing, answers, the tagline's
// decryption) and on every blink of the cursor.
new MutationObserver(() => {
  copyDirty = true;
  if (reduced) requestAnimationFrame(() => render(40000));
}).observe(main, { subtree: true, childList: true, characterData: true, attributes: true });

/* ---------- The mirror wall ---------- */

// The sky the mirrors reflect: dark, with slowly orbiting glows (faint grey,
// so the facets sit near black, or coloured with ?tint). A function of the
// reflected ray's direction, so it costs nothing to animate.
const SKY_GLSL = /* glsl */ `
  vec3 glow(vec3 d, vec3 dir, vec3 col, float tight) {
    return col * pow(max(dot(d, normalize(dir)), 0.0), tight);
  }
  vec3 sky(vec3 d, float time, float tint) {
    float t = time * 0.07;
    vec3 c1 = mix(vec3(0.1), vec3(0.0, 0.9, 1.0), tint);
    vec3 c2 = mix(vec3(0.07), vec3(0.48, 0.18, 0.97), tint);
    vec3 c3 = mix(vec3(0.08), vec3(0.95, 0.03, 0.64), tint);
    vec3 c4 = mix(vec3(0.12), vec3(0.24, 1.0, 0.71), tint);
    vec3 c = mix(vec3(0.004), vec3(0.012, 0.008, 0.03), tint);
    c += glow(d, vec3(sin(t), cos(t * 0.8), 0.6), c1, 6.0) * 0.55;
    c += glow(d, vec3(cos(t * 1.1 + 2.0), sin(t * 0.7), 0.4), c2, 5.0) * 0.6;
    c += glow(d, vec3(sin(t * 0.9 + 4.0), sin(t * 1.3 + 1.0), 0.8), c3, 7.0) * 0.5;
    c += glow(d, vec3(cos(t * 0.6 + 5.0), cos(t + 3.0), -0.5), c4, 8.0) * 0.35;
    return c;
  }
`;

const mirrorMat = new ShaderMaterial({
  vertexColors: true,
  uniforms: {
    uTime: { value: 0 },
    uTint: { value: tinted ? 1 : 0 },
    uCopy: { value: null },
    uCopyCenter: { value: new Vector3(0, 0, COPY_Z) },
    uCopyHalf: { value: new Vector2(1, 1) },
    uLight: { value: new Vector3(0, 0, 3) },
  },
  vertexShader: /* glsl */ `
    varying vec3 vWorld;
    varying vec3 vTint;
    void main() {
      vec4 world = modelMatrix * vec4(position, 1.0);
      vWorld = world.xyz;
      vTint = color;
      gl_Position = projectionMatrix * viewMatrix * world;
    }
  `,
  fragmentShader: /* glsl */ `
    uniform float uTime;
    uniform float uTint;
    uniform sampler2D uCopy;
    uniform vec3 uCopyCenter;
    uniform vec2 uCopyHalf;
    uniform vec3 uLight;
    varying vec3 vWorld;
    varying vec3 vTint;
    ${SKY_GLSL}
    void main() {
      // Flat facets: the normal comes from the triangle's own slope.
      vec3 n = normalize(cross(dFdx(vWorld), dFdy(vWorld)));
      vec3 toEye = cameraPosition - vWorld;
      if (dot(n, toEye) < 0.0) n = -n;
      vec3 v = normalize(-toEye);
      vec3 r = reflect(v, n);

      // Untinted, the sky is kept very dim so the facets sit near black and
      // the real logo is the brightest thing on the page.
      vec3 col = sky(r, uTime, uTint) * mix(0.25, 1.0, uTint);

      // Follow the reflected ray to the copy's plane and sample the page there.
      // x is flipped so the reflection reads mirror-reversed.
      float t = (uCopyCenter.z - vWorld.z) / max(r.z, 1e-4);
      vec2 q = vWorld.xy + r.xy * t;
      vec2 uv = (q - uCopyCenter.xy) / (2.0 * uCopyHalf) + 0.5;
      uv.x = 1.0 - uv.x;
      vec4 page = texture2D(uCopy, uv);
      float inside = step(0.0, uv.x) * step(uv.x, 1.0) * step(0.0, uv.y) * step(uv.y, 1.0);
      // Reflections are a smoked, much darker copy of the page, so the real
      // logo and chat always read brighter than anything in the mirrors.
      col += page.rgb * page.a * 0.1 * inside * step(0.0, r.z);

      // Glints from the light that follows the cursor: a tight core and a soft halo.
      vec3 l = normalize(uLight - vWorld);
      vec3 h = normalize(l - v);
      float nh = max(dot(n, h), 0.0);
      col += vec3(pow(nh, 900.0) * 2.0 + pow(nh, 60.0) * 0.05);

      gl_FragColor = vec4(col * 0.92 * vTint, 1.0);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }
  `,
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
const tints = !tinted
  ? [[1, 1, 1]]
  : [
      [1.0, 1.0, 1.0],
      [0.85, 0.95, 1.05],
      [0.95, 0.85, 1.05],
      [1.0, 0.9, 1.0],
      [0.85, 1.0, 0.98],
    ];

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

  // Non-indexed, so every facet is its own flat mirror.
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

// A light that follows the cursor (or wanders on its own) puts moving glints on
// the mirrors; it is the uLight uniform in the mirror shader.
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

// Hang the copy so that, in a flat wall, its reflection is the page scaled by
// REFLECT_SCALE about the middle of the content (logo to chat). In a flat
// mirror at z = 0, a point at z = COPY_Z appears at depth -COPY_Z, so from the
// camera it looks shrunk by CAM_Z / (CAM_Z + COPY_Z); the copy is scaled up by
// the inverse to cancel that.
function placeCopy() {
  const { w, h } = visibleSize();
  const lr = logoEl.getBoundingClientRect();
  const cr = chatEl.getBoundingClientRect();
  const midX = ((Math.min(lr.left, cr.left) + Math.max(lr.right, cr.right)) / 2 / window.innerWidth - 0.5) * w;
  const midY = -((lr.top + cr.bottom) / 2 / window.innerHeight - 0.5) * h;
  const s = (CAM_Z + COPY_Z) / CAM_Z;
  const k = REFLECT_SCALE;
  mirrorMat.uniforms.uCopyCenter.value.set(s * midX * (1 - k), s * midY * (1 - k), COPY_Z);
  mirrorMat.uniforms.uCopyHalf.value.set((s * k * w) / 2, (s * k * h) / 2);
}

function resize() {
  const W = window.innerWidth;
  const H = window.innerHeight;
  renderer.setSize(W, H, false);
  camera.aspect = W / H;
  camera.updateProjectionMatrix();
  buildWall();
  sizeCopy();
  placeCopy();
}

/* ---------- Loop ---------- */

const lightTarget = { x: 0, y: 0 };
let lastBlink = -1;
function render(now) {
  const t = now / 1000;
  mirrorMat.uniforms.uTime.value = t;
  updateWall(t);

  const { w, h } = visibleSize();
  const tx = pointer.active ? pointer.x * w * 0.5 : Math.sin(t * 0.11) * w * 0.35;
  const ty = pointer.active ? pointer.y * h * 0.5 : Math.sin(t * 0.17 + 1.3) * h * 0.35;
  lightTarget.x += (tx - lightTarget.x) * 0.05;
  lightTarget.y += (ty - lightTarget.y) * 0.05;
  mirrorMat.uniforms.uLight.value.set(lightTarget.x, lightTarget.y, 3);

  // The page fades and settles in over its first few seconds; follow it, then
  // redraw only on changes and cursor blinks.
  const blink = Math.floor(performance.now() / 525) % 2;
  if (copyDirty || blink !== lastBlink || performance.now() < 6000) {
    drawCopy(performance.now());
    copyTex.needsUpdate = true;
    copyDirty = false;
    lastBlink = blink;
  }
  mirrorMat.uniforms.uCopy.value = copyTex;

  renderer.render(scene, camera);
}

resize();
window.addEventListener("resize", () => {
  resize();
  if (reduced) render(40000);
});
document.fonts.ready.then(() => {
  placeCopy();
  copyDirty = true;
  if (reduced) render(40000);
});

if (reduced) {
  render(40000);
} else {
  renderer.setAnimationLoop(render);
}
