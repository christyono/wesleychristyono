/**
 * The violin on the home page.
 *
 * Grains lie on a thin plate. Playing a note makes the plate vibrate in a
 * pattern (src/data/modes.bin). Grains get thrown off the parts that move and
 * collect along the lines that stay still. Scrolling can also lift every grain
 * into a loose cloud and drop it back.
 */
import * as THREE from 'three';
import outline from '../data/outline.json';
import modesUrl from '../data/modes.bin?url';

const HALF_W = 0.62;
const HALF_H = 1.03;
const GW = 80;
const GH = 132;
const MODES = 12;
const MASK = 400; // mask pixels per unit
const MW = Math.round(HALF_W * 2 * MASK);
const MH = Math.round(HALF_H * 2 * MASK);
export const STRING_X = [-0.1125, -0.0375, 0.0375, 0.1125];
const PLUCK_Z = 0.13;
const BRIDGE_Y = -0.07;

// Shaders here write screen colours directly, so keep hex values as they are.
THREE.ColorManagement.enabled = false;
const ICE = new THREE.Color('#e4f4ef');
const AMBER = new THREE.Color('#ffb45c');
const ROSE = new THREE.Color('#ff5d8f');

export interface Pose {
  x: number;
  y: number;
  z: number;
  rx: number;
  ry: number;
  rz: number;
}

function outlinePath(): Path2D {
  const p = new Path2D();
  const s = outline.start;
  p.moveTo(s[0], s[1]);
  const right = outline.half;
  for (const c of right) p.bezierCurveTo(c[0], c[1], c[2], c[3], c[4], c[5]);
  for (let i = right.length - 1; i >= 0; i--) {
    const c = right[i];
    const from = i ? right[i - 1].slice(4) : s;
    p.bezierCurveTo(-c[2], c[3], -c[0], c[1], -from[0], from[1]);
  }
  p.closePath();
  return p;
}

function outlinePoints(per = 40): THREE.Vector2[] {
  const pts: THREE.Vector2[] = [];
  let a = outline.start;
  for (const c of outline.half) {
    const curve = new THREE.CubicBezierCurve(
      new THREE.Vector2(a[0], a[1]),
      new THREE.Vector2(c[0], c[1]),
      new THREE.Vector2(c[2], c[3]),
      new THREE.Vector2(c[4], c[5]),
    );
    pts.push(...curve.getPoints(per).slice(0, -1));
    a = c.slice(4);
  }
  const left = pts.slice(1).map((p) => new THREE.Vector2(-p.x, p.y));
  return [...pts, new THREE.Vector2(0, -1), ...left.reverse()];
}

function drawMask(): { canvas: HTMLCanvasElement; bits: Uint8Array } {
  const canvas = document.createElement('canvas');
  canvas.width = MW;
  canvas.height = MH;
  const g = canvas.getContext('2d', { willReadFrequently: true })!;
  g.setTransform(MASK, 0, 0, -MASK, HALF_W * MASK, HALF_H * MASK);
  g.fillStyle = '#fff';
  g.fill(outlinePath());
  g.globalCompositeOperation = 'destination-out';
  const { curve: c, eyes, width } = outline.fHole;
  g.lineWidth = width;
  g.lineCap = 'round';
  for (const s of [1, -1]) {
    g.beginPath();
    g.moveTo(s * c[0], c[1]);
    g.bezierCurveTo(s * c[2], c[3], s * c[4], c[5], s * c[6], c[7]);
    g.stroke();
    for (const [x, y, r] of eyes) {
      g.beginPath();
      g.arc(s * x, y, r, 0, Math.PI * 2);
      g.fill();
    }
  }
  const px = g.getImageData(0, 0, MW, MH).data;
  const bits = new Uint8Array(MW * MH);
  for (let i = 0; i < bits.length; i++) bits[i] = px[i * 4 + 3] > 127 ? 1 : 0;
  return { canvas, bits };
}

/** The gentle arch of a violin top: the mask, blurred. */
function archTexture(bits: Uint8Array): THREE.DataTexture {
  const k = 5;
  const w = Math.floor(MW / k);
  const h = Math.floor(MH / k);
  let a = new Float32Array(w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) a[y * w + x] = bits[y * k * MW + x * k];
  const r = 7;
  for (let pass = 0; pass < 6; pass++) {
    const b = new Float32Array(w * h);
    const across = pass % 2 === 0;
    for (let y = 0; y < h; y++)
      for (let x = 0; x < w; x++) {
        let sum = 0;
        for (let d = -r; d <= r; d++) {
          const xx = across ? x + d : x;
          const yy = across ? y : y + d;
          if (xx >= 0 && xx < w && yy >= 0 && yy < h) sum += a[yy * w + xx];
        }
        b[y * w + x] = sum / (2 * r + 1);
      }
    a = b;
  }
  const data = new Uint16Array(w * h);
  for (let i = 0; i < data.length; i++) data[i] = THREE.DataUtils.toHalfFloat(a[i]);
  return halfTexture(data, w, h);
}

function halfTexture(data: Uint16Array, w: number, h: number): THREE.DataTexture {
  const t = new THREE.DataTexture(data, w, h, THREE.RedFormat, THREE.HalfFloatType);
  t.minFilter = t.magFilter = THREE.LinearFilter;
  t.needsUpdate = true;
  return t;
}

export async function createPlate(canvas: HTMLCanvasElement, still: boolean) {
  const raw = new Int8Array(await (await fetch(modesUrl)).arrayBuffer());
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'low-power' });
  renderer.outputColorSpace = THREE.LinearSRGBColorSpace;
  renderer.setClearColor(0x000000, 0);
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(32, 1, 0.1, 40);
  camera.position.set(0, 0, 5);
  const body = new THREE.Group();
  scene.add(body);

  const { canvas: maskCanvas, bits } = drawMask();
  const onPlate = (x: number, y: number) => {
    const i = Math.floor((x + HALF_W) * MASK);
    const j = Math.floor((HALF_H - y) * MASK);
    return i >= 0 && j >= 0 && i < MW && j < MH && bits[j * MW + i] === 1;
  };

  // ---- the pattern being played -------------------------------------------
  const field = new Float32Array(GW * GH);
  const fieldHalf = new Uint16Array(GW * GH);
  const fieldTex = halfTexture(fieldHalf, GW, GH);
  let mode = 0;
  function setMode(m: number) {
    mode = ((m % MODES) + MODES) % MODES;
    const at = mode * GW * GH;
    for (let i = 0; i < field.length; i++) {
      field[i] = raw[at + i] / 127;
      fieldHalf[i] = THREE.DataUtils.toHalfFloat(field[i]);
    }
    fieldTex.needsUpdate = true;
  }
  const sample = (x: number, y: number) => {
    const u = Math.min(GW - 1.001, Math.max(0, ((x + HALF_W) / (2 * HALF_W)) * GW - 0.5));
    const v = Math.min(GH - 1.001, Math.max(0, ((HALF_H - y) / (2 * HALF_H)) * GH - 0.5));
    const i = u | 0;
    const j = v | 0;
    const a = u - i;
    const b = v - j;
    const k = j * GW + i;
    return (
      (field[k] * (1 - a) + field[k + 1] * a) * (1 - b) + (field[k + GW] * (1 - a) + field[k + GW + 1] * a) * b
    );
  };

  // ---- shared uniforms ----------------------------------------------------
  const u = {
    uTime: { value: 0 },
    uEnergy: { value: 0 },
    uScatter: { value: 0 },
    uField: { value: fieldTex },
    uMask: { value: new THREE.CanvasTexture(maskCanvas) },
    uArch: { value: archTexture(bits) },
    uLight: { value: new THREE.Vector2(0.4, 0.6) },
    uDim: { value: 1 },
    uSize: { value: 1 },
  };
  u.uMask.value.anisotropy = 8;

  // ---- the plate ----------------------------------------------------------
  const top = new THREE.Mesh(
    new THREE.PlaneGeometry(HALF_W * 2, HALF_H * 2, 60, 100),
    new THREE.ShaderMaterial({
      uniforms: u,
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      vertexShader: /* glsl */ `
        uniform sampler2D uField, uArch;
        uniform float uTime, uEnergy;
        varying vec2 vUv, vP;
        varying vec3 vEye;
        void main() {
          vUv = uv;
          vP = position.xy;
          vec2 f = vec2(uv.x, 1.0 - uv.y);
          vec3 p = position;
          p.z = texture2D(uField, f).r * uEnergy * 0.035 * sin(uTime * 26.0) - 0.004;
          vec4 mv = modelViewMatrix * vec4(p, 1.0);
          vEye = mv.xyz;
          gl_Position = projectionMatrix * mv;
        }`,
      fragmentShader: /* glsl */ `
        uniform sampler2D uMask, uArch, uField;
        uniform vec2 uLight;
        uniform float uEnergy, uTime, uScatter, uDim;
        varying vec2 vUv, vP;
        varying vec3 vEye;
        uniform mat3 normalMatrix;
        void main() {
          float m = texture2D(uMask, vUv).a;
          if (m < 0.05) discard;
          vec2 f = vec2(vUv.x, 1.0 - vUv.y);
          vec2 e = vec2(1.0 / 60.0, 1.0 / 100.0);
          float ax = texture2D(uArch, f + vec2(e.x, 0.)).r - texture2D(uArch, f - vec2(e.x, 0.)).r;
          float ay = texture2D(uArch, f - vec2(0., e.y)).r - texture2D(uArch, f + vec2(0., e.y)).r;
          float wx = texture2D(uField, f + vec2(e.x, 0.)).r - texture2D(uField, f - vec2(e.x, 0.)).r;
          float wy = texture2D(uField, f - vec2(0., e.y)).r - texture2D(uField, f + vec2(0., e.y)).r;
          float shake = uEnergy * sin(uTime * 26.0) * 0.5;
          vec3 n = normalize(normalMatrix * normalize(vec3(-vec2(ax, ay) * 2.6 - vec2(wx, wy) * shake, 1.0)));
          vec3 v = normalize(-vEye);
          float facing = abs(dot(n, v));
          float rim = pow(1.0 - facing, 2.2);
          vec3 l = normalize(vec3(uLight * 2.2, 1.6));
          float spec = pow(max(dot(reflect(-l, n), v), 0.0), 26.0);
          float sheen = pow(max(dot(reflect(-l, n), v), 0.0), 4.0);
          // Thin-film tint: the colour slides from teal to rose to amber with the angle.
          float film = facing * 2.4 + vP.y * 0.22;
          vec3 tint = mix(vec3(0.09, 0.42, 0.44), vec3(1.0, 0.365, 0.56), smoothstep(0.55, 0.0, abs(film - 1.55)));
          tint = mix(tint, vec3(1.0, 0.7, 0.36), smoothstep(0.35, 0.0, abs(film - 1.05)));
          vec3 col = vec3(0.03, 0.21, 0.23) + tint * (rim * 1.0 + sheen * 0.45 + 0.1) + vec3(0.9, 0.97, 0.95) * spec * 0.5;
          float edge = smoothstep(0.1, 0.5, m) * smoothstep(1.0, 0.72, m);
          col = mix(col, vec3(0.8, 0.95, 0.92), edge * 0.85);
          float a = 0.5 + rim * 0.35 + sheen * 0.2 + spec * 0.4 + edge * 0.6;
          gl_FragColor = vec4(col, clamp(a, 0.0, 1.0) * smoothstep(0.05, 0.4, m) * (1.0 - uScatter * 0.92) * uDim);
        }`,
    }),
  );
  top.renderOrder = 2;

  // ---- sides and back -----------------------------------------------------
  const rimPts = outlinePoints();
  const depth = 0.2;
  const wall: number[] = [];
  const idx: number[] = [];
  rimPts.forEach((p, i) => {
    wall.push(p.x, p.y, 0, p.x, p.y, -depth);
    const a = i * 2;
    const b = ((i + 1) % rimPts.length) * 2;
    idx.push(a, a + 1, b, b, a + 1, b + 1);
  });
  const wallGeo = new THREE.BufferGeometry();
  wallGeo.setAttribute('position', new THREE.Float32BufferAttribute(wall, 3));
  wallGeo.setIndex(idx);
  wallGeo.computeVertexNormals();
  const glass = (strength: number) =>
    new THREE.ShaderMaterial({
      uniforms: { uScatter: u.uScatter, uDim: u.uDim },
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      vertexShader: /* glsl */ `
        varying vec3 vN, vEye; varying float vZ;
        void main() {
          vN = normalMatrix * normal; vZ = position.z;
          vec4 mv = modelViewMatrix * vec4(position, 1.0);
          vEye = mv.xyz;
          gl_Position = projectionMatrix * mv;
        }`,
      fragmentShader: /* glsl */ `
        uniform float uScatter, uDim;
        varying vec3 vN, vEye; varying float vZ;
        void main() {
          float facing = abs(dot(normalize(vN), normalize(-vEye)));
          float rim = pow(1.0 - facing, 1.6);
          vec3 col = mix(vec3(0.05, 0.34, 0.36), mix(vec3(1.0, 0.42, 0.56), vec3(1.0, 0.7, 0.36), smoothstep(-0.2, 0.0, vZ)), rim * 0.8);
          gl_FragColor = vec4(col, (0.12 + rim * 0.5) * ${strength.toFixed(2)} * (1.0 - uScatter * 0.94) * uDim);
        }`,
    });
  const ribs = new THREE.Mesh(wallGeo, glass(1));
  ribs.renderOrder = 1;
  const backLine = new THREE.LineLoop(
    new THREE.BufferGeometry().setFromPoints(rimPts.map((p) => new THREE.Vector3(p.x, p.y, -depth))),
    new THREE.LineBasicMaterial({ color: '#7fc4c0', transparent: true, opacity: 0.35, depthWrite: false }),
  );
  body.add(ribs, backLine, top);

  const bridgeShape = new THREE.Shape();
  bridgeShape.moveTo(-0.16, 0);
  bridgeShape.quadraticCurveTo(-0.13, 0.1, -0.135, 0.12);
  bridgeShape.quadraticCurveTo(0, 0.175, 0.135, 0.12);
  bridgeShape.quadraticCurveTo(0.13, 0.1, 0.16, 0);
  bridgeShape.quadraticCurveTo(0.1, 0.0, 0.085, 0.035);
  bridgeShape.quadraticCurveTo(0, 0.07, -0.085, 0.035);
  bridgeShape.quadraticCurveTo(-0.1, 0.0, -0.16, 0);
  const bridge = new THREE.Mesh(
    new THREE.ExtrudeGeometry(bridgeShape, { depth: 0.018, bevelEnabled: false, curveSegments: 16 }),
    glass(2.2),
  );
  bridge.rotation.x = Math.PI / 2;
  bridge.position.y = BRIDGE_Y;
  bridge.renderOrder = 4;
  body.add(bridge);

  // ---- strings ------------------------------------------------------------
  const strings = STRING_X.map((x, i) => {
    const amp = { value: 0 };
    const seg = 90;
    const y0 = 2.6;
    const y1 = -0.82;
    const zAt = (y: number) => {
      const crown = 0.142 + 0.012 * (1 - Math.abs(x) / 0.1125);
      return y > BRIDGE_Y ? crown - (y - BRIDGE_Y) * 0.012 : crown - ((BRIDGE_Y - y) / (BRIDGE_Y - y1)) * (crown - 0.03);
    };
    const path = new THREE.CurvePath<THREE.Vector3>();
    const at = (y: number) => new THREE.Vector3(x * (y < BRIDGE_Y ? 1 - (BRIDGE_Y - y) * 0.7 : 1), y, zAt(y));
    path.add(new THREE.LineCurve3(at(y0), at(BRIDGE_Y)));
    path.add(new THREE.LineCurve3(at(BRIDGE_Y), at(y1)));
    const mesh = new THREE.Mesh(
      new THREE.TubeGeometry(path, seg, 0.0042 - i * 0.0007, 5, false),
      new THREE.ShaderMaterial({
        uniforms: { ...u, uAmp: amp },
        transparent: true,
        depthWrite: false,
        vertexShader: /* glsl */ `
          uniform float uAmp, uTime;
          varying float vY;
          void main() {
            vY = position.y;
            vec3 p = position;
            float t = clamp((p.y - ${BRIDGE_Y.toFixed(3)}) / ${(y0 - BRIDGE_Y).toFixed(3)}, 0.0, 1.0);
            p.x += sin(t * 3.14159) * uAmp * 0.05 * sin(uTime * ${(38 + i * 9).toFixed(1)});
            gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
          }`,
        fragmentShader: /* glsl */ `
          uniform float uAmp, uScatter, uDim;
          varying float vY;
          void main() {
            float fade = smoothstep(2.5, 1.0, vY);
            vec3 col = mix(vec3(0.74, 0.88, 0.86), vec3(1.0, 0.705, 0.36), clamp(uAmp * 1.6, 0.0, 1.0));
            gl_FragColor = vec4(col, fade * (0.8 - uScatter * 0.75) * uDim);
          }`,
      }),
    );
    mesh.renderOrder = 5;
    body.add(mesh);
    return amp;
  });

  // ---- grains -------------------------------------------------------------
  const small = Math.min(innerWidth, innerHeight) < 600;
  const N = small ? 16000 : 42000;
  const grain = new Float32Array(N * 3); // x, y, heat
  const seed = new Float32Array(N * 4);
  const drop = (i: number) => {
    let x = 0;
    let y = 0;
    do {
      x = (Math.random() * 2 - 1) * HALF_W;
      y = (Math.random() * 2 - 1) * HALF_H;
    } while (!onPlate(x, y));
    grain[i * 3] = x;
    grain[i * 3 + 1] = y;
  };
  for (let i = 0; i < N; i++) {
    drop(i);
    for (let k = 0; k < 4; k++) seed[i * 4 + k] = Math.random();
  }
  const geo = new THREE.BufferGeometry();
  const grainAttr = new THREE.BufferAttribute(grain, 3);
  grainAttr.setUsage(THREE.DynamicDrawUsage);
  geo.setAttribute('position', grainAttr);
  geo.setAttribute('aSeed', new THREE.BufferAttribute(seed, 4));
  const grains = new THREE.Points(
    geo,
    new THREE.ShaderMaterial({
      uniforms: { ...u, uIce: { value: ICE }, uAmber: { value: AMBER }, uRose: { value: ROSE } },
      transparent: true,
      depthWrite: false,
      vertexShader: /* glsl */ `
        attribute vec4 aSeed;
        uniform float uTime, uScatter, uSize, uEnergy;
        uniform vec3 uIce, uAmber, uRose;
        varying vec3 vCol;
        varying float vA;
        void main() {
          float heat = position.z;
          float hop = heat * abs(sin(uTime * (9.0 + aSeed.x * 8.0) + aSeed.y * 6.283));
          vec3 lie = vec3(position.xy, 0.006 + hop * 0.2);
          vec3 cloud = (aSeed.xyz - 0.5) * vec3(5.2, 5.2, 4.4);
          cloud += 0.16 * sin(uTime * 0.35 + aSeed.yzx * 12.0);
          float s = smoothstep(0.0, 1.0, clamp(uScatter * 1.7 - aSeed.w * 0.7, 0.0, 1.0));
          vec3 p = mix(lie, cloud, s);
          vec3 hot = mix(uRose, uAmber, aSeed.x);
          vCol = mix(uIce, hot, clamp(heat * 1.5, 0.0, 1.0));
          vec3 loose = aSeed.w < 0.72 ? uIce : mix(uRose, uAmber, step(0.35, aSeed.x));
          vCol = mix(vCol, loose, s);
          vec4 mv = modelViewMatrix * vec4(p, 1.0);
          gl_Position = projectionMatrix * mv;
          float d = -mv.z;
          gl_PointSize = min(uSize * (0.75 + aSeed.y * 0.6) * mix(1.0, 1.7, s) * 5.0 / d, uSize * 9.0);
          // Far grains dim, so the cloud reads as deep space and not confetti.
          vA = mix(0.92, clamp(1.75 - d * 0.27, 0.12, 0.95), s) * smoothstep(0.3, 1.0, d);
          // Keep the side the words are on quieter.
          vA *= 1.0 - 0.6 * s * smoothstep(0.25, -0.5, gl_Position.x / gl_Position.w);
        }`,
      fragmentShader: /* glsl */ `
        uniform float uDim;
        varying vec3 vCol;
        varying float vA;
        void main() {
          float r = length(gl_PointCoord - 0.5);
          if (r > 0.5) discard;
          gl_FragColor = vec4(vCol, vA * smoothstep(0.5, 0.3, r) * uDim);
        }`,
    }),
  );
  grains.frustumCulled = false;
  grains.renderOrder = 3;
  body.add(grains);

  let energy = 0;
  let jolt = 0;
  function step() {
    for (let i = 0; i < N; i++) {
      const k = i * 3;
      const x = grain[k];
      const y = grain[k + 1];
      const f = sample(x, y);
      const a = Math.abs(f);
      const drive = energy * a;
      const throwBy = drive * 0.034 + jolt * 0.03;
      let nx = x + (Math.random() - 0.5) * throwBy;
      let ny = y + (Math.random() - 0.5) * throwBy;
      // The slope of the vibration pushes grains toward the still lines.
      const h = 0.012;
      const gx = (Math.abs(sample(x + h, y)) - Math.abs(sample(x - h, y))) / (2 * h);
      const gy = (Math.abs(sample(x, y + h)) - Math.abs(sample(x, y - h))) / (2 * h);
      nx -= gx * drive * 0.0011;
      ny -= gy * drive * 0.0011;
      if (onPlate(nx, ny)) {
        grain[k] = nx;
        grain[k + 1] = ny;
      }
      grain[k + 2] = drive;
    }
    grainAttr.needsUpdate = true;
    energy *= 0.988;
    jolt *= 0.86;
    if (energy < 0.02) energy = 0;
    if (jolt < 0.01) jolt = 0;
  }

  /** Jump straight to the finished pattern, for people who prefer no motion. */
  function settle() {
    energy = 1;
    for (let i = 0; i < 160; i++) {
      energy = 1;
      step();
    }
    energy = jolt = 0;
    for (let i = 0; i < N; i++) grain[i * 3 + 2] = 0;
  }

  // ---- movement and drawing ------------------------------------------------
  const pose: Pose = { x: 0, y: 0, z: 0, rx: 0, ry: 0, rz: 0 };
  const lean = new THREE.Vector2();
  const leanTo = new THREE.Vector2();
  let scatter = 0;
  let running = false;
  let visible = true;
  let last = 0;
  let acc = 0;
  let onFrame: (energy: number, time: number) => void = () => {};

  function resize() {
    const w = canvas.clientWidth;
    const h = canvas.clientHeight;
    const dpr = Math.min(devicePixelRatio, small ? 2 : 1.75);
    renderer.setPixelRatio(dpr);
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    u.uSize.value = Math.max(1.35, h / 520) * dpr;
    wake();
  }

  function draw(dt: number) {
    u.uTime.value += dt;
    u.uEnergy.value = energy;
    u.uScatter.value = scatter;
    lean.lerp(leanTo, 1 - Math.exp(-dt * 5));
    u.uLight.value.set(0.25 + lean.x * 0.9, 0.5 + lean.y * 0.9);
    body.position.set(pose.x, pose.y, pose.z);
    body.rotation.set(pose.rx - lean.y * 0.14, pose.ry + lean.x * 0.2, pose.rz);
    (backLine.material as THREE.LineBasicMaterial).opacity = 0.35 * (1 - scatter) * u.uDim.value;
    onFrame(energy, u.uTime.value);
    renderer.render(scene, camera);
  }

  function frame(now: number) {
    if (!running) return;
    const dt = Math.min(0.05, (now - last) / 1000 || 0.016);
    last = now;
    acc += dt;
    // The physics runs at a fixed rate, so it looks the same at 60 and 120 Hz.
    let steps = 0;
    while (acc > 1 / 60 && steps < 2) {
      if (energy > 0 || jolt > 0) step();
      for (const s of strings) s.value = s.value < 0.01 ? 0 : s.value * 0.972;
      acc -= 1 / 60;
      steps++;
    }
    if (steps === 2) acc = 0;
    draw(dt);
    const busy =
      energy > 0 || jolt > 0 || scatter > 0.001 || strings.some((s) => s.value > 0) || lean.distanceTo(leanTo) > 0.002;
    if (busy && visible && !document.hidden) requestAnimationFrame(frame);
    else running = false;
  }

  /** Draw again. Does nothing extra while the loop is already going. */
  function wake() {
    if (still) {
      draw(0);
      return;
    }
    if (running || !visible || document.hidden) return;
    running = true;
    last = performance.now();
    requestAnimationFrame(frame);
  }

  new ResizeObserver(resize).observe(canvas);
  new IntersectionObserver(([e]) => {
    visible = e.isIntersecting;
    if (visible) wake();
  }).observe(canvas);
  document.addEventListener('visibilitychange', wake);

  function play(m: number, string: number | null) {
    setMode(m);
    if (still) {
      for (let i = 0; i < N; i++) drop(i);
      settle();
    } else {
      energy = 1;
      jolt = 1;
      if (string !== null) strings[string].value = 1;
    }
    wake();
  }

  const ray = new THREE.Raycaster();
  const plane = new THREE.Plane();
  const hit = new THREE.Vector3();
  /** Where a screen point lands on the plate, in plate units. */
  function locate(clientX: number, clientY: number): { x: number; y: number } | null {
    const r = canvas.getBoundingClientRect();
    ray.setFromCamera(
      new THREE.Vector2(((clientX - r.left) / r.width) * 2 - 1, 1 - ((clientY - r.top) / r.height) * 2),
      camera,
    );
    body.updateMatrixWorld();
    const n = new THREE.Vector3(0, 0, 1).transformDirection(body.matrixWorld);
    plane.setFromNormalAndCoplanarPoint(n, new THREE.Vector3(0, 0, PLUCK_Z).applyMatrix4(body.matrixWorld));
    if (!ray.ray.intersectPlane(plane, hit)) return null;
    body.worldToLocal(hit);
    return { x: hit.x, y: hit.y };
  }

  setMode(0);
  resize();

  return {
    play,
    locate,
    onPlate,
    wake,
    setScatter(v: number) {
      scatter = still ? 0 : v;
    },
    setPose(p: Pose) {
      Object.assign(pose, p);
    },
    setDim(v: number) {
      u.uDim.value = v;
    },
    lean(x: number, y: number) {
      if (still) return;
      leanTo.set(x, y);
      wake();
    },
    /** Throw the grains around as they land, so they arrive moving. */
    rescatter() {
      for (let i = 0; i < N; i++) drop(i);
      grainAttr.needsUpdate = true;
    },
    set onFrame(fn: (energy: number, time: number) => void) {
      onFrame = fn;
    },
    get aspect() {
      return camera.aspect;
    },
  };
}

export type Plate = Awaited<ReturnType<typeof createPlate>>;
