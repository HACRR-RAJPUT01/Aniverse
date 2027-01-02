import * as THREE from 'three';
import {RoomEnvironment} from 'three/examples/jsm/environments/RoomEnvironment.js';
import {getSplashTiming, type SplashPhase} from '../../utils/splash';

export interface AniVerse3DCallbacks {
  onPhaseChange?: (phase: SplashPhase) => void;
  onProgress?: (progress: number) => void;
  onComplete?: () => void;
}

export interface AniVerse3DController {
  skip: () => void;
  dispose: () => void;
}

const SOFTWARE_GL_RE = /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i;

function detectSoftwareGl(gl: WebGLRenderingContext | WebGL2RenderingContext): boolean {
  try {
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    if (ext) {
      const renderer = String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) ?? '');
      return SOFTWARE_GL_RE.test(renderer);
    }
    const basic = String(gl.getParameter(gl.RENDERER) ?? '');
    return SOFTWARE_GL_RE.test(basic);
  } catch {
    return false;
  }
}

/** Deterministic PRNG so procedural textures and rocks look rich every load. */
function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function createLacqueredWoodTextures(maxAniso: number) {
  const size = 256;
  const rng = mulberry32(42);

  const colorCanvas = document.createElement('canvas');
  colorCanvas.width = size;
  colorCanvas.height = size;
  const cctx = colorCanvas.getContext('2d')!;

  const bumpCanvas = document.createElement('canvas');
  bumpCanvas.width = size;
  bumpCanvas.height = size;
  const bctx = bumpCanvas.getContext('2d')!;

  // Rich, deep Japanese vermilion lacquer base
  cctx.fillStyle = '#5c140c';
  cctx.fillRect(0, 0, size, size);
  bctx.fillStyle = '#808080';
  bctx.fillRect(0, 0, size, size);

  for (let x = 0; x < size; x += 2) {
    const streak = rng();
    const darkness = 0.65 + streak * 0.45;
    const r = Math.min(255, Math.floor(132 * darkness));
    const g = Math.min(255, Math.floor(26 * darkness));
    const b = Math.min(255, Math.floor(16 * darkness));
    cctx.fillStyle = `rgba(${r},${g},${b},${0.32 + streak * 0.38})`;
    cctx.fillRect(x, 0, 2, size);

    const bv = Math.floor(88 + streak * 82);
    bctx.fillStyle = `rgba(${bv},${bv},${bv},0.5)`;
    bctx.fillRect(x, 0, 2, size);
  }

  // Subtle weathered patina near base
  const patina = cctx.createLinearGradient(0, size * 0.62, 0, size);
  patina.addColorStop(0, 'rgba(10,6,8,0)');
  patina.addColorStop(1, 'rgba(8,5,7,0.68)');
  cctx.fillStyle = patina;
  cctx.fillRect(0, 0, size, size);

  const map = new THREE.CanvasTexture(colorCanvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.anisotropy = maxAniso;

  const bumpMap = new THREE.CanvasTexture(bumpCanvas);
  bumpMap.wrapS = bumpMap.wrapT = THREE.RepeatWrapping;
  bumpMap.anisotropy = maxAniso;

  return {map, bumpMap};
}

function createRadialGlowTexture(
  stops: Array<[number, string]>,
  size = 256,
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const half = size / 2;
  const grad = ctx.createRadialGradient(half, half, 0, half, half, half);
  for (const [offset, color] of stops) {
    grad.addColorStop(offset, color);
  }
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createGodRayTexture(): THREE.CanvasTexture {
  const w = 128;
  const h = 256;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;

  const vGrad = ctx.createLinearGradient(0, 0, 0, h);
  vGrad.addColorStop(0, 'rgba(255,165,96,0.42)');
  vGrad.addColorStop(0.5, 'rgba(255,90,32,0.14)');
  vGrad.addColorStop(1, 'rgba(255,55,15,0)');
  ctx.fillStyle = vGrad;
  ctx.fillRect(0, 0, w, h);

  ctx.globalCompositeOperation = 'destination-in';
  const hGrad = ctx.createLinearGradient(0, 0, w, 0);
  hGrad.addColorStop(0, 'rgba(0,0,0,0)');
  hGrad.addColorStop(0.32, 'rgba(0,0,0,0.62)');
  hGrad.addColorStop(0.5, 'rgba(0,0,0,1)');
  hGrad.addColorStop(0.68, 'rgba(0,0,0,0.62)');
  hGrad.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = hGrad;
  ctx.fillRect(0, 0, w, h);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createMistWispTexture(): THREE.CanvasTexture {
  const w = 512;
  const h = 160;
  const rng = mulberry32(777);
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;

  for (let i = 0; i < 20; i++) {
    const cx = 60 + rng() * (w - 120);
    const cy = h * 0.4 + rng() * h * 0.4;
    const rx = 70 + rng() * 115;
    const ry = 20 + rng() * 32;
    const g = ctx.createRadialGradient(cx, cy, 4, cx, cy, rx);
    g.addColorStop(0, 'rgba(185,110,82,0.18)');
    g.addColorStop(0.5, 'rgba(75,52,66,0.08)');
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.save();
    ctx.translate(cx, cy);
    ctx.scale(1, ry / rx);
    ctx.translate(-cx, -cy);
    ctx.fillStyle = g;
    ctx.fillRect(cx - rx, cy - rx, rx * 2, rx * 2);
    ctx.restore();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createPlaqueTexture(): THREE.CanvasTexture {
  const w = 128;
  const h = 192;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#09090d';
  ctx.fillRect(0, 0, w, h);

  ctx.strokeStyle = '#8b5e34';
  ctx.lineWidth = 4;
  ctx.strokeRect(10, 10, w - 20, h - 20);
  ctx.strokeStyle = '#ff6524';
  ctx.lineWidth = 2;
  ctx.strokeRect(19, 19, w - 38, h - 38);

  const cx = w / 2;
  const cy = h / 2;
  const glow = ctx.createRadialGradient(cx, cy, 2, cx, cy, 42);
  glow.addColorStop(0, 'rgba(255,120,45,0.48)');
  glow.addColorStop(1, 'rgba(255,95,31,0)');
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, w, h);

  ctx.strokeStyle = '#ffd6b0';
  ctx.lineWidth = 5;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.beginPath();
  ctx.moveTo(cx, cy - 36);
  ctx.lineTo(cx - 25, cy + 32);
  ctx.moveTo(cx, cy - 36);
  ctx.lineTo(cx + 25, cy + 32);
  ctx.moveTo(cx - 16, cy + 12);
  ctx.lineTo(cx + 16, cy + 12);
  ctx.stroke();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/** Sculpted upward-sweeping Japanese Torii kasagi upper lintel. */
function createCurvedLintelGeometry(width: number, thickness: number, depth: number): THREE.ExtrudeGeometry {
  const half = width / 2;
  const shape = new THREE.Shape();
  shape.moveTo(-half, 0.24);
  shape.quadraticCurveTo(0, -0.14, half, 0.24);
  shape.lineTo(half + 0.14, 0.54);
  shape.quadraticCurveTo(0, 0.14, -half - 0.14, 0.54);
  shape.closePath();

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth,
    bevelEnabled: true,
    bevelSegments: 3,
    steps: 1,
    bevelSize: thickness,
    bevelThickness: thickness,
  });
  geo.center();
  return geo;
}

/** Smooth indexed organic volcanic basalt boulder with deterministic noise. */
function createBasaltBoulderGeometry(seed: number): THREE.BufferGeometry {
  const geo = new THREE.SphereGeometry(1, 28, 18);
  const pos = geo.getAttribute('position') as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const n =
      0.84 +
      0.14 * Math.sin(x * 2.3 + seed) * Math.cos(z * 2.0 - seed * 0.7) +
      0.06 * Math.sin(y * 3.4 + x * 1.8) +
      0.04 * Math.cos(z * 4.2 - y * 2.7 + seed);
    const flatY = y < 0 ? y * 0.52 : y * 0.92;
    pos.setXYZ(i, x * n, flatY * n, z * n);
  }
  geo.computeVertexNormals();
  return geo;
}

/** Distant caldera mountain silhouette band encircling the back horizon. */
function createMountainSilhouetteGeometry(): THREE.BufferGeometry {
  const shape = new THREE.Shape();
  shape.moveTo(-48, -0.4);
  const pts: Array<[number, number]> = [
    [-48, 6.2],
    [-38, 7.6],
    [-29, 5.1],
    [-22, 6.5],
    [-16, 4.1],
    [-11, 2.0],
    [-6, 1.1],
    [0, 0.55],
    [6, 1.2],
    [12, 2.4],
    [18, 5.3],
    [25, 4.0],
    [32, 7.1],
    [40, 5.5],
    [48, 6.0],
  ];
  for (const [x, y] of pts) shape.lineTo(x, y);
  shape.lineTo(48, -0.4);
  shape.closePath();
  return new THREE.ShapeGeometry(shape);
}

/**
 * Computes responsive camera Z distance so the sweeping Torii gate + lanterns always fit
 * comfortably inside both widescreen desktop (16:9) and narrow portrait mobile (9:19.5) viewports.
 */
function getResponsiveCameraZ(aspect: number, baseZ: number): number {
  const vFovRad = THREE.MathUtils.degToRad(42);
  const hFovTan = Math.tan(vFovRad / 2) * Math.max(0.35, aspect);
  // Ensure +/- 5.1m horizontal span (full curved kasagi wings) fits with breathing room
  const fitZ = 5.1 / hFovTan - 2.0;
  return Math.max(baseZ, fitZ);
}

/**
 * Mounts the photorealistic 3D Twilight Torii & Eclipse Lake opening scene for AniVerse.
 * Zero external asset fetches — all textures, stars, glowing bokeh embers, volumetric rays,
 * rippling sunset water shader, and mist wisps are procedurally synthesized in code.
 */
export function mountAniVerse3DIntro(
  container: HTMLElement,
  callbacks: AniVerse3DCallbacks,
): AniVerse3DController {
  const timing = getSplashTiming();
  const width = Math.max(1, container.clientWidth || window.innerWidth);
  const height = Math.max(1, container.clientHeight || window.innerHeight);

  const renderer = new THREE.WebGLRenderer({
    antialias: true,
    alpha: false,
    powerPreference: 'high-performance',
  });
  const gl = renderer.getContext();
  const isSoftwareGl = detectSoftwareGl(gl);

  renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2));
  renderer.setSize(width, height);
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.08;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.shadowMap.enabled = !isSoftwareGl;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.domElement.style.display = 'block';
  renderer.domElement.style.width = '100%';
  renderer.domElement.style.height = '100%';
  container.appendChild(renderer.domElement);

  const maxAniso = renderer.capabilities.getMaxAnisotropy();

  const scene = new THREE.Scene();
  scene.background = new THREE.Color('#07070c');
  scene.fog = new THREE.FogExp2('#140a0e', 0.022);

  const aspect = width / height;
  const camera = new THREE.PerspectiveCamera(42, aspect, 0.1, 150);
  camera.position.set(0, 1.55, getResponsiveCameraZ(aspect, 12.2));
  camera.lookAt(0, 2.55, -4);

  // Subtle studio environment reflections for bronze hardware without washing out dark water/lacquer
  const pmrem = new THREE.PMREMGenerator(renderer);
  const envTex = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  scene.environment = envTex;

  const disposables: Array<{dispose: () => void}> = [pmrem, envTex];

  // ===== 1. Atmospheric Twilight Sky Dome (Custom GLSL Shader, No Blocky Stars) =====
  const skyGeo = new THREE.SphereGeometry(85, 32, 24);
  const skyUniforms = {
    uTime: {value: 0},
    uIgnite: {value: 0.35},
  };
  const skyMat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
    uniforms: skyUniforms,
    vertexShader: `
      varying vec3 vWorldPos;
      void main() {
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorldPos = wp.xyz;
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: `
      varying vec3 vWorldPos;
      uniform float uTime;
      uniform float uIgnite;

      float hash(vec2 p) {
        return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
      }

      float noise(vec2 p) {
        vec2 i = floor(p);
        vec2 f = fract(p);
        f = f * f * (3.0 - 2.0 * f);
        float a = hash(i);
        float b = hash(i + vec2(1.0, 0.0));
        float c = hash(i + vec2(0.0, 1.0));
        float d = hash(i + vec2(1.0, 1.0));
        return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
      }

      void main() {
        vec3 dir = normalize(vWorldPos);
        float h = clamp(dir.y, -0.05, 1.0);

        vec3 zenith = vec3(0.015, 0.022, 0.052);
        vec3 midSky = vec3(0.062, 0.044, 0.088);
        vec3 duskBand = vec3(0.28, 0.075, 0.048);
        vec3 emberHorizon = vec3(0.95, 0.30, 0.075);

        vec3 col = mix(midSky, zenith, smoothstep(0.08, 0.62, h));
        col = mix(duskBand, col, smoothstep(0.0, 0.28, h));

        // Concentrated solar-horizon warmth right behind the Torii gate
        float sunAlign = max(0.0, dot(normalize(vec3(dir.x, dir.y * 1.4, dir.z)), normalize(vec3(0.0, 0.14, -1.0))));
        float horizonGlow = pow(sunAlign, 5.5) * (1.0 - smoothstep(0.06, 0.56, h));
        float sunBloom = pow(sunAlign, 20.0) * (0.65 + 0.5 * uIgnite);

        col += emberHorizon * (horizonGlow * (0.58 + 0.42 * uIgnite) + sunBloom * 0.72);

        // Soft drifting high-altitude dusk cloud bands catching ember underlight
        if (h > 0.015) {
          vec2 cuv = dir.xz / (h + 0.2) * 1.5 + vec2(uTime * 0.012, 0.0);
          float cl = noise(cuv * 2.1) * 0.58 + noise(cuv * 4.4 + 3.1) * 0.28 + noise(cuv * 9.0 + 1.7) * 0.14;
          float cloudMask = smoothstep(0.46, 0.78, cl) * smoothstep(0.015, 0.14, h) * (1.0 - smoothstep(0.32, 0.68, h));
          vec3 cloudCol = mix(vec3(0.09, 0.065, 0.11), vec3(0.98, 0.42, 0.16), pow(sunAlign, 3.6) * (0.55 + 0.4 * uIgnite));
          col = mix(col, cloudCol, cloudMask * 0.46);
        }

        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });
  const skyDome = new THREE.Mesh(skyGeo, skyMat);
  scene.add(skyDome);
  disposables.push(skyGeo, skyMat);

  // Crisp pinpoint starfield (separate THREE.Points with smooth circular radial texture!)
  const starTex = createRadialGlowTexture([
    [0, 'rgba(255,255,255,1)'],
    [0.25, 'rgba(215,230,255,0.85)'],
    [0.6, 'rgba(150,180,255,0.18)'],
    [1, 'rgba(0,0,0,0)'],
  ], 32);
  const starRng = mulberry32(808);
  const starCount = 190;
  const starPositions = new Float32Array(starCount * 3);
  for (let i = 0; i < starCount; i++) {
    const theta = (starRng() - 0.5) * Math.PI * 1.15;
    const elev = 0.24 + starRng() * 0.92;
    const r = 64 + starRng() * 8;
    starPositions[i * 3] = Math.sin(theta) * Math.cos(elev) * r;
    starPositions[i * 3 + 1] = Math.sin(elev) * r;
    starPositions[i * 3 + 2] = -Math.cos(theta) * Math.cos(elev) * r;
  }
  const starGeo = new THREE.BufferGeometry();
  starGeo.setAttribute('position', new THREE.BufferAttribute(starPositions, 3));
  const starMat = new THREE.PointsMaterial({
    map: starTex,
    size: 0.42,
    sizeAttenuation: true,
    transparent: true,
    opacity: 0.72,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    fog: false,
  });
  const stars = new THREE.Points(starGeo, starMat);
  scene.add(stars);
  disposables.push(starTex, starGeo, starMat);

  // ===== 2. Balanced Moody Twilight Lighting Rig =====
  const hemi = new THREE.HemisphereLight('#5c74a8', '#220b05', 0.55);
  scene.add(hemi);

  const keyLight = new THREE.DirectionalLight('#ff7630', 2.4);
  keyLight.position.set(0, 3.6, -18);
  scene.add(keyLight);

  const rimCool = new THREE.DirectionalLight('#5577c8', 0.42);
  rimCool.position.set(-7.5, 5.5, 7.5);
  scene.add(rimCool);

  const rimWarm = new THREE.DirectionalLight('#ff5a1a', 0.65);
  rimWarm.position.set(6.5, 2.8, 5.5);
  scene.add(rimWarm);

  // Positioned behind the Torii gate so beams get dramatic warm rim glow without front blowout
  const portalPoint = new THREE.PointLight('#FF5514', 12, 26, 1.5);
  portalPoint.position.set(0, 2.9, -5.8);
  scene.add(portalPoint);

  const lanternLightL = new THREE.PointLight('#ff8f32', 3.4, 9, 1.8);
  lanternLightL.position.set(-3.15, 3.1, 0.2);
  scene.add(lanternLightL);

  const lanternLightR = new THREE.PointLight('#ff8f32', 3.4, 9, 1.8);
  lanternLightR.position.set(3.15, 3.1, 0.2);
  scene.add(lanternLightR);

  // ===== 3. Custom Photorealistic Obsidian Water Lake Shader (Rippled Ember Mirror!) =====
  const waterUniforms = {
    uTime: {value: 0},
    uIgnite: {value: 0.35},
  };
  const waterGeo = new THREE.PlaneGeometry(130, 130, 1, 1);
  const waterMat = new THREE.ShaderMaterial({
    uniforms: waterUniforms,
    vertexShader: `
      varying vec3 vWorldPos;
      void main() {
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorldPos = wp.xyz;
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: `
      varying vec3 vWorldPos;
      uniform float uTime;
      uniform float uIgnite;

      float hash(vec2 p) {
        return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
      }

      float noise(vec2 p) {
        vec2 i = floor(p);
        vec2 f = fract(p);
        f = f * f * (3.0 - 2.0 * f);
        float a = hash(i);
        float b = hash(i + vec2(1.0, 0.0));
        float c = hash(i + vec2(0.0, 1.0));
        float d = hash(i + vec2(1.0, 1.0));
        return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
      }

      void main() {
        vec2 wp = vWorldPos.xz;
        float dist = length(wp - vec2(0.0, 10.0));

        // Layered horizontal wind ripples travelling smoothly
        float r1 = noise(vec2(wp.x * 0.55, wp.y * 2.9 - uTime * 0.42));
        float r2 = noise(vec2(wp.x * 1.15 - uTime * 0.14, wp.y * 6.2 + uTime * 0.25));
        float r3 = sin(wp.y * 4.5 + r1 * 2.6 - uTime * 1.15) * 0.5 + 0.5;
        float ripple = (r1 * 0.48 + r2 * 0.32 + r3 * 0.20);

        // Ink-dark obsidian water base with subtle dusk sky bounce toward horizon
        float horizonFade = smoothstep(-2.0, -34.0, wp.y);
        vec3 baseCol = mix(vec3(0.014, 0.018, 0.032), vec3(0.052, 0.024, 0.032), horizonFade);
        baseCol += vec3(0.02, 0.014, 0.018) * (ripple - 0.5);

        // Shimmering molten-ember eclipse reflection path sliced across waves
        float xDist = abs(wp.x + (ripple - 0.5) * (1.2 + horizonFade * 2.6));
        float pathMask = smoothstep(-16.0, -1.5, -abs(wp.y + 8.0) * 0.25);
        float broadGlow = exp(-xDist * xDist * 0.095) * smoothstep(14.0, -18.0, wp.y);
        float coreStreak = exp(-xDist * xDist * 0.72) * pow(ripple, 2.2) * (0.65 + 0.45 * uIgnite);

        // Reflected crimson Torii pillar shimmer lines beneath x = +/- 2.55
        float legL = exp(-pow(wp.x + 2.55 + (ripple - 0.5) * 0.45, 2.0) * 3.8);
        float legR = exp(-pow(wp.x - 2.55 + (ripple - 0.5) * 0.45, 2.0) * 3.8);
        float legSpan = smoothstep(-3.0, -0.5, wp.y) * smoothstep(9.5, 0.0, wp.y);
        float legRefl = (legL + legR) * legSpan * (0.38 + 0.35 * ripple);

        vec3 col = baseCol;
        col += vec3(0.68, 0.20, 0.055) * broadGlow * (0.48 + 0.32 * uIgnite) * (0.55 + 0.65 * ripple);
        col += vec3(1.0, 0.62, 0.26) * coreStreak * 1.15 * pathMask;
        col += vec3(0.72, 0.16, 0.08) * legRefl;

        // Subtle warm lantern shimmer spots near base of pillars
        float lanL = exp(-dot(wp - vec2(-3.12, 1.4), wp - vec2(-3.12, 1.4)) * 0.32);
        float lanR = exp(-dot(wp - vec2(3.12, 1.4), wp - vec2(3.12, 1.4)) * 0.32);
        col += vec3(1.0, 0.48, 0.16) * (lanL + lanR) * (0.28 + 0.28 * ripple) * uIgnite;

        // Seamless fog fade to horizon
        float fogAmt = 1.0 - exp(-pow(dist * 0.021, 2.0));
        col = mix(col, vec3(0.085, 0.036, 0.044), clamp(fogAmt, 0.0, 1.0));

        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });
  const water = new THREE.Mesh(waterGeo, waterMat);
  water.rotation.x = -Math.PI / 2;
  water.position.y = 0;
  scene.add(water);
  disposables.push(waterGeo, waterMat);

  // ===== 4. Distant Caldera Mountain Silhouettes =====
  const mtnGeo = createMountainSilhouetteGeometry();
  const mtnMat = new THREE.MeshBasicMaterial({color: '#08060c'});
  const mountains = new THREE.Mesh(mtnGeo, mtnMat);
  mountains.position.set(0, -0.05, -30);
  scene.add(mountains);
  disposables.push(mtnGeo, mtnMat);

  // ===== 5. Monumental Backlit Eclipse Solar Orb + Layered Corona =====
  const eclipseGroup = new THREE.Group();
  eclipseGroup.position.set(0, 3.0, -22.0);
  scene.add(eclipseGroup);

  const coronaOuterTex = createRadialGlowTexture([
    [0, 'rgba(255,140,60,0.72)'],
    [0.24, 'rgba(255,72,20,0.34)'],
    [0.58, 'rgba(180,35,10,0.1)'],
    [1, 'rgba(0,0,0,0)'],
  ]);
  const coronaOuterMat = new THREE.SpriteMaterial({
    map: coronaOuterTex,
    transparent: true,
    opacity: 0.9,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    fog: false,
  });
  const coronaOuter = new THREE.Sprite(coronaOuterMat);
  coronaOuter.scale.set(19, 19, 1);
  coronaOuter.position.z = -0.5;
  coronaOuter.renderOrder = 1;
  eclipseGroup.add(coronaOuter);

  const coronaInnerTex = createRadialGlowTexture([
    [0, 'rgba(255,235,195,0.92)'],
    [0.34, 'rgba(255,120,40,0.68)'],
    [0.64, 'rgba(255,58,14,0.18)'],
    [1, 'rgba(0,0,0,0)'],
  ]);
  const coronaInnerMat = new THREE.SpriteMaterial({
    map: coronaInnerTex,
    transparent: true,
    opacity: 0.95,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    fog: false,
  });
  const coronaInner = new THREE.Sprite(coronaInnerMat);
  coronaInner.scale.set(7.4, 7.4, 1);
  coronaInner.position.z = -0.25;
  coronaInner.renderOrder = 2;
  eclipseGroup.add(coronaInner);

  // Solid ink-black eclipsed sun disc rendered cleanly IN FRONT of the corona glow
  const eclipseDiscGeo = new THREE.CircleGeometry(2.15, 64);
  const eclipseDiscMat = new THREE.MeshBasicMaterial({color: '#040306', fog: false});
  const eclipseDisc = new THREE.Mesh(eclipseDiscGeo, eclipseDiscMat);
  eclipseDisc.position.z = 0.05;
  eclipseDisc.renderOrder = 4;
  eclipseGroup.add(eclipseDisc);

  const eclipseRimGeo = new THREE.RingGeometry(2.12, 2.26, 64);
  const eclipseRimMat = new THREE.MeshBasicMaterial({
    color: '#ffbe82',
    transparent: true,
    opacity: 0.95,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    fog: false,
  });
  const eclipseRim = new THREE.Mesh(eclipseRimGeo, eclipseRimMat);
  eclipseRim.position.z = 0.08;
  eclipseRim.renderOrder = 5;
  eclipseGroup.add(eclipseRim);

  disposables.push(
    coronaOuterTex,
    coronaOuterMat,
    coronaInnerTex,
    coronaInnerMat,
    eclipseDiscGeo,
    eclipseDiscMat,
    eclipseRimGeo,
    eclipseRimMat,
  );

  // ===== 6. Composite Multi-Part Torii Shrine Gate =====
  const {map: woodMap, bumpMap: woodBump} = createLacqueredWoodTextures(maxAniso);
  disposables.push(woodMap, woodBump);

  // Deep moody crimson lacquer with restrained specular so beams never wash out to white/pink
  const lacquerMat = new THREE.MeshPhysicalMaterial({
    color: '#c94330',
    map: woodMap,
    bumpMap: woodBump,
    bumpScale: 0.045,
    roughness: 0.62,
    metalness: 0.04,
    clearcoat: 0.1,
    clearcoatRoughness: 0.55,
    envMapIntensity: 0.12,
  });
  const darkIronMat = new THREE.MeshStandardMaterial({
    color: '#0e1015',
    metalness: 0.68,
    roughness: 0.42,
    envMapIntensity: 0.28,
  });
  const basaltMat = new THREE.MeshStandardMaterial({
    color: '#0f1014',
    roughness: 0.88,
    metalness: 0.05,
    envMapIntensity: 0.12,
  });
  const bronzeMat = new THREE.MeshStandardMaterial({
    color: '#8a6236',
    metalness: 0.85,
    roughness: 0.28,
    envMapIntensity: 0.55,
  });
  const emberGlassMat = new THREE.MeshStandardMaterial({
    color: '#ffd2a0',
    emissive: '#ff6d20',
    emissiveIntensity: 2.3,
    roughness: 0.25,
    metalness: 0.02,
  });
  const plaqueTex = createPlaqueTexture();
  const plaqueMat = new THREE.MeshStandardMaterial({
    color: '#ffffff',
    map: plaqueTex,
    emissive: '#ff5f1f',
    emissiveMap: plaqueTex,
    emissiveIntensity: 0.65,
    roughness: 0.35,
    metalness: 0.25,
    envMapIntensity: 0.25,
  });
  disposables.push(lacquerMat, darkIronMat, basaltMat, bronzeMat, emberGlassMat, plaqueTex, plaqueMat);

  const toriiGroup = new THREE.Group();
  toriiGroup.position.set(0, 0, -2.0);
  scene.add(toriiGroup);

  const contactTex = createRadialGlowTexture([
    [0, 'rgba(0,0,0,0.78)'],
    [0.5, 'rgba(0,0,0,0.38)'],
    [1, 'rgba(0,0,0,0)'],
  ], 128);
  const contactMat = new THREE.MeshBasicMaterial({
    map: contactTex,
    transparent: true,
    opacity: 0.72,
    depthWrite: false,
  });
  const contactGeo = new THREE.CircleGeometry(1.25, 24);
  disposables.push(contactTex, contactMat, contactGeo);

  // Tapered shrine pillars (LatheGeometry)
  const pillarPts = [
    new THREE.Vector2(0.32, 0),
    new THREE.Vector2(0.3, 0.7),
    new THREE.Vector2(0.24, 3.8),
    new THREE.Vector2(0.22, 5.15),
  ];
  const pillarGeo = new THREE.LatheGeometry(pillarPts, 24);
  const plinthGeo = new THREE.CylinderGeometry(0.42, 0.54, 0.72, 16);
  const collarGeo = new THREE.CylinderGeometry(0.268, 0.282, 0.16, 20);
  const baseCollarGeo = new THREE.CylinderGeometry(0.35, 0.38, 0.26, 20);
  disposables.push(pillarGeo, plinthGeo, collarGeo, baseCollarGeo);

  for (const side of [-1, 1]) {
    const leg = new THREE.Group();
    leg.position.set(side * 2.55, 0, 0);

    const plinth = new THREE.Mesh(plinthGeo, basaltMat);
    plinth.position.y = 0.24;
    leg.add(plinth);

    const contactDisc = new THREE.Mesh(contactGeo, contactMat);
    contactDisc.rotation.x = -Math.PI / 2;
    contactDisc.position.y = 0.03;
    leg.add(contactDisc);

    const pillar = new THREE.Mesh(pillarGeo, lacquerMat);
    pillar.rotation.z = side * 0.045;
    leg.add(pillar);

    const bCollar = new THREE.Mesh(baseCollarGeo, darkIronMat);
    bCollar.position.y = 0.65;
    leg.add(bCollar);

    const tCollar = new THREE.Mesh(collarGeo, bronzeMat);
    tCollar.position.set(-side * 0.19, 4.18, 0);
    leg.add(tCollar);

    toriiGroup.add(leg);
  }

  // Lower nuki tie-beam + dark iron mortise wedges
  const nukiGeo = new THREE.BoxGeometry(7.25, 0.34, 0.28);
  const nuki = new THREE.Mesh(nukiGeo, lacquerMat);
  nuki.position.set(0, 4.18, 0);
  toriiGroup.add(nuki);

  const wedgeGeo = new THREE.BoxGeometry(0.14, 0.44, 0.36);
  for (const side of [-1, 1]) {
    const wedge = new THREE.Mesh(wedgeGeo, darkIronMat);
    wedge.position.set(side * 2.38, 4.18, 0);
    toriiGroup.add(wedge);
  }
  disposables.push(nukiGeo, wedgeGeo);

  // Upper shimaki support lintel
  const shimakiGeo = createCurvedLintelGeometry(8.15, 0.055, 0.48);
  const shimaki = new THREE.Mesh(shimakiGeo, lacquerMat);
  shimaki.position.set(0, 5.1, 0);
  toriiGroup.add(shimaki);

  // Crowning curved dark-iron kasagi roof cap
  const kasagiGeo = createCurvedLintelGeometry(8.75, 0.075, 0.62);
  const kasagi = new THREE.Mesh(kasagiGeo, darkIronMat);
  kasagi.position.set(0, 5.44, 0);
  toriiGroup.add(kasagi);
  disposables.push(shimakiGeo, kasagiGeo);

  // Center gakuzuka plaque frame
  const plaqueFrameGeo = new THREE.BoxGeometry(0.92, 1.24, 0.14);
  const plaqueFrame = new THREE.Mesh(plaqueFrameGeo, darkIronMat);
  plaqueFrame.position.set(0, 4.62, 0.04);
  toriiGroup.add(plaqueFrame);

  const plaqueFaceGeo = new THREE.PlaneGeometry(0.76, 1.06);
  const plaqueFace = new THREE.Mesh(plaqueFaceGeo, plaqueMat);
  plaqueFace.position.set(0, 4.62, 0.12);
  toriiGroup.add(plaqueFace);
  disposables.push(plaqueFrameGeo, plaqueFaceGeo);

  // Hanging bronze lanterns (toro) flanking the gate with gentle sway
  const lanternGroups: THREE.Group[] = [];
  const chainGeo = new THREE.CylinderGeometry(0.018, 0.018, 0.58, 8);
  const lanternCapGeo = new THREE.ConeGeometry(0.28, 0.18, 6);
  const lanternCoreGeo = new THREE.CylinderGeometry(0.14, 0.12, 0.34, 6);
  const lanternBaseGeo = new THREE.CylinderGeometry(0.18, 0.14, 0.08, 6);
  const lanternHaloTex = createRadialGlowTexture([
    [0, 'rgba(255,190,115,0.68)'],
    [0.45, 'rgba(255,95,28,0.22)'],
    [1, 'rgba(0,0,0,0)'],
  ], 128);
  const lanternHaloMat = new THREE.SpriteMaterial({
    map: lanternHaloTex,
    transparent: true,
    opacity: 0.78,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  disposables.push(chainGeo, lanternCapGeo, lanternCoreGeo, lanternBaseGeo, lanternHaloTex, lanternHaloMat);

  for (const side of [-1, 1]) {
    const lGroup = new THREE.Group();
    lGroup.position.set(side * 3.12, 4.02, 0.22);

    const chain = new THREE.Mesh(chainGeo, darkIronMat);
    chain.position.y = -0.29;
    lGroup.add(chain);

    const cap = new THREE.Mesh(lanternCapGeo, bronzeMat);
    cap.position.y = -0.6;
    lGroup.add(cap);

    const core = new THREE.Mesh(lanternCoreGeo, emberGlassMat);
    core.position.y = -0.82;
    lGroup.add(core);

    const halo = new THREE.Sprite(lanternHaloMat);
    halo.position.y = -0.82;
    halo.scale.set(1.9, 1.9, 1);
    lGroup.add(halo);

    const base = new THREE.Mesh(lanternBaseGeo, darkIronMat);
    base.position.y = -1.01;
    lGroup.add(base);

    toriiGroup.add(lGroup);
    lanternGroups.push(lGroup);
  }

  // ===== 7. Organic Volcanic Basalt Shoreline Boulders =====
  const rockPlacements = [
    {x: -6.4, z: 3.1, sx: 1.55, sy: 0.65, sz: 1.25, ry: 0.4, seed: 1.1},
    {x: -4.9, z: 5.0, sx: 0.92, sy: 0.36, sz: 0.85, ry: 1.3, seed: 2.3},
    {x: 6.5, z: 2.8, sx: 1.7, sy: 0.7, sz: 1.3, ry: -0.7, seed: 3.7},
    {x: 5.0, z: 5.4, sx: 0.88, sy: 0.34, sz: 0.9, ry: 0.9, seed: 4.5},
    {x: -8.8, z: -5.2, sx: 2.35, sy: 0.98, sz: 1.75, ry: 0.2, seed: 5.9},
    {x: 8.9, z: -5.6, sx: 2.45, sy: 1.05, sz: 1.85, ry: -0.5, seed: 6.4},
  ];
  for (const r of rockPlacements) {
    const geo = createBasaltBoulderGeometry(r.seed);
    const rock = new THREE.Mesh(geo, basaltMat);
    rock.position.set(r.x, r.sy * 0.14, r.z);
    rock.scale.set(r.sx, r.sy, r.sz);
    rock.rotation.set(0.05, r.ry, 0.04);
    scene.add(rock);
    disposables.push(geo);
  }

  // ===== 8. Volumetric God-Ray Light Shafts Through the Gate =====
  const godRayTex = createGodRayTexture();
  const rayGeo = new THREE.PlaneGeometry(3.4, 15.5);
  const rayMeshes: Array<{mesh: THREE.Mesh; mat: THREE.MeshBasicMaterial; baseRot: number; phase: number}> = [];
  const rayConfigs = [
    {x: -1.45, y: 3.0, z: -3.2, rot: 0.28, w: 0.95},
    {x: -0.5, y: 3.3, z: -3.8, rot: 0.12, w: 1.15},
    {x: 0.45, y: 3.4, z: -3.5, rot: -0.1, w: 1.12},
    {x: 1.5, y: 3.0, z: -3.0, rot: -0.26, w: 0.9},
    {x: 0.0, y: 3.5, z: -4.6, rot: 0.0, w: 1.55},
  ];
  for (let i = 0; i < rayConfigs.length; i++) {
    const rc = rayConfigs[i];
    const mat = new THREE.MeshBasicMaterial({
      map: godRayTex,
      transparent: true,
      opacity: 0.2,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    const mesh = new THREE.Mesh(rayGeo, mat);
    mesh.position.set(rc.x, rc.y, rc.z);
    mesh.rotation.z = rc.rot;
    mesh.rotation.x = 0.22;
    mesh.scale.set(rc.w, 1, 1);
    scene.add(mesh);
    rayMeshes.push({mesh, mat, baseRot: rc.rot, phase: i * 1.3});
    disposables.push(mat);
  }
  disposables.push(godRayTex, rayGeo);

  // ===== 9. Drifting Low Horizon Mist Sheets =====
  const mistTex = createMistWispTexture();
  const mistGeo = new THREE.PlaneGeometry(18, 4.2);
  const mistLayers: Array<{mesh: THREE.Mesh; speed: number; baseX: number}> = [];
  const mistConfigs = [
    {x: -2.2, y: 1.05, z: -0.8, op: 0.3, speed: 0.22},
    {x: 2.5, y: 1.35, z: -5.5, op: 0.24, speed: -0.18},
    {x: 0.0, y: 1.65, z: -11.0, op: 0.2, speed: 0.14},
  ];
  for (const mc of mistConfigs) {
    const mat = new THREE.MeshBasicMaterial({
      map: mistTex,
      transparent: true,
      opacity: mc.op,
      depthWrite: false,
    });
    const mesh = new THREE.Mesh(mistGeo, mat);
    mesh.position.set(mc.x, mc.y, mc.z);
    scene.add(mesh);
    mistLayers.push({mesh, speed: mc.speed, baseX: mc.x});
    disposables.push(mat);
  }
  disposables.push(mistTex, mistGeo);

  // ===== 10. Floating Soft-Bokeh Warm Ember Particles =====
  const bokehTex = createRadialGlowTexture([
    [0, 'rgba(255,220,165,1)'],
    [0.32, 'rgba(255,112,42,0.58)'],
    [0.65, 'rgba(255,58,14,0.16)'],
    [1, 'rgba(255,40,10,0)'],
  ], 64);
  const emberCount = 105;
  const rng = mulberry32(2027);
  const emberPositions = new Float32Array(emberCount * 3);
  const emberSeeds = Array.from({length: emberCount}, (_, i) => {
    const x = (rng() - 0.5) * 16;
    const y = 0.2 + rng() * 6.8;
    const z = -9 + rng() * 18;
    emberPositions[i * 3] = x;
    emberPositions[i * 3 + 1] = y;
    emberPositions[i * 3 + 2] = z;
    return {
      baseX: x,
      speedY: 0.22 + rng() * 0.42,
      swayFreq: 0.8 + rng() * 1.4,
      swayAmp: 0.18 + rng() * 0.35,
      phase: rng() * Math.PI * 2,
    };
  });
  const emberGeo = new THREE.BufferGeometry();
  emberGeo.setAttribute('position', new THREE.BufferAttribute(emberPositions, 3));
  const emberMat = new THREE.PointsMaterial({
    map: bokehTex,
    size: 0.22,
    sizeAttenuation: true,
    transparent: true,
    opacity: 0.85,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const embers = new THREE.Points(emberGeo, emberMat);
  scene.add(embers);
  disposables.push(bokehTex, emberGeo, emberMat);

  const onResize = () => {
    const w = Math.max(1, container.clientWidth || window.innerWidth);
    const h = Math.max(1, container.clientHeight || window.innerHeight);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    renderer.setSize(w, h);
  };
  window.addEventListener('resize', onResize);

  const webgl2 =
    typeof WebGL2RenderingContext !== 'undefined' && gl instanceof WebGL2RenderingContext
      ? gl
      : null;

  function scheduleNextFrame(cb: FrameRequestCallback): number {
    if (!isSoftwareGl) {
      return window.requestAnimationFrame(cb);
    }
    if (webgl2) {
      const fence = webgl2.fenceSync(webgl2.SYNC_GPU_COMMANDS_COMPLETE, 0);
      webgl2.flush();
      const poll = () => {
        if (disposed || !fence) return;
        const status = webgl2.getSyncParameter(fence, webgl2.SYNC_STATUS);
        if (status === webgl2.SIGNALED) {
          webgl2.deleteSync(fence);
          paceTimer = window.setTimeout(() => {
            if (!disposed) rafId = window.requestAnimationFrame(cb);
          }, 80);
        } else {
          paceTimer = window.setTimeout(poll, 16);
        }
      };
      paceTimer = window.setTimeout(poll, 16);
      return 0;
    }
    paceTimer = window.setTimeout(() => {
      if (!disposed) rafId = window.requestAnimationFrame(cb);
    }, 80);
    return 0;
  }

  let disposed = false;
  let completed = false;
  let rafId = 0;
  let paceTimer = 0;
  let currentPhase: SplashPhase = 'assemble';
  let lastFrameMs = performance.now();
  const startMs = lastFrameMs;

  const finish = () => {
    if (completed) return;
    completed = true;
    currentPhase = 'done';
    callbacks.onPhaseChange?.('done');
    callbacks.onProgress?.(1);
    callbacks.onComplete?.();
  };

  const posAttr = emberGeo.getAttribute('position') as THREE.BufferAttribute;

  const tick = (now: number) => {
    if (disposed || completed) return;
    const dt = Math.min(0.05, Math.max(0.001, (now - lastFrameMs) / 1000));
    lastFrameMs = now;
    const elapsedMs = now - startMs;
    const tSec = elapsedMs / 1000;

    let nextPhase: SplashPhase = 'assemble';
    if (elapsedMs >= timing.doneMs) {
      finish();
      return;
    } else if (elapsedMs >= timing.revealMs) {
      nextPhase = 'reveal';
    } else if (elapsedMs >= timing.igniteMs) {
      nextPhase = 'ignite';
    }
    if (nextPhase !== currentPhase) {
      currentPhase = nextPhase;
      callbacks.onPhaseChange?.(nextPhase);
    }

    const overallProgress = Math.min(1, elapsedMs / timing.doneMs);
    callbacks.onProgress?.(overallProgress);

    const isIgnite = nextPhase === 'ignite' || nextPhase === 'reveal';
    const isReveal = nextPhase === 'reveal';
    const revealT = isReveal
      ? Math.min(1, (elapsedMs - timing.revealMs) / (timing.doneMs - timing.revealMs))
      : 0;
    const igniteGoal = isReveal ? 1.35 : isIgnite ? 1.0 : 0.42;

    skyUniforms.uTime.value = tSec;
    skyUniforms.uIgnite.value = THREE.MathUtils.damp(skyUniforms.uIgnite.value, igniteGoal, 2.8, dt);

    waterUniforms.uTime.value = tSec;
    waterUniforms.uIgnite.value = skyUniforms.uIgnite.value;

    // Gentle breeze sway on hanging lanterns & warm organic ember flicker
    for (let i = 0; i < lanternGroups.length; i++) {
      lanternGroups[i].rotation.z = Math.sin(tSec * 1.45 + i * 1.9) * 0.05;
      lanternGroups[i].rotation.x = Math.cos(tSec * 1.15 + i * 1.1) * 0.025;
    }
    const flicker = 1 + Math.sin(tSec * 9.5) * 0.06 + Math.sin(tSec * 17.3) * 0.03;
    const targetLantern = (isIgnite ? 5.8 : 3.2) * flicker;
    lanternLightL.intensity = THREE.MathUtils.damp(lanternLightL.intensity, targetLantern, 5, dt);
    lanternLightR.intensity = THREE.MathUtils.damp(lanternLightR.intensity, targetLantern, 5, dt);
    emberGlassMat.emissiveIntensity = THREE.MathUtils.damp(
      emberGlassMat.emissiveIntensity,
      (isIgnite ? 2.8 : 1.7) * flicker,
      5,
      dt,
    );
    portalPoint.intensity = THREE.MathUtils.damp(
      portalPoint.intensity,
      isReveal ? 28 : isIgnite ? 20 : 12,
      3.2,
      dt,
    );

    const coronaScale = 1 + Math.sin(tSec * 1.2) * 0.03 + revealT * 0.42;
    coronaOuter.scale.set(19 * coronaScale, 19 * coronaScale, 1);
    coronaInner.scale.set(7.4 * (1 + revealT * 0.35), 7.4 * (1 + revealT * 0.35), 1);

    for (const ray of rayMeshes) {
      const pulse = 0.78 + Math.sin(tSec * 1.2 + ray.phase) * 0.22;
      const targetOp = (isReveal ? 0.34 : isIgnite ? 0.25 : 0.14) * pulse;
      ray.mat.opacity = THREE.MathUtils.damp(ray.mat.opacity, targetOp, 3, dt);
      ray.mesh.rotation.z = ray.baseRot + Math.sin(tSec * 0.45 + ray.phase) * 0.025;
    }

    for (const m of mistLayers) {
      m.mesh.position.x = m.baseX + Math.sin(tSec * m.speed) * 2.4;
    }

    for (let i = 0; i < emberCount; i++) {
      const s = emberSeeds[i];
      let y = posAttr.getY(i) + s.speedY * dt * (isIgnite ? 1.45 : 0.9);
      if (y > 7.4) y = 0.15;
      const x = s.baseX + Math.sin(tSec * s.swayFreq + s.phase) * s.swayAmp;
      posAttr.setXY(i, x, y);
    }
    posAttr.needsUpdate = true;

    const baseZ = isReveal ? 6.0 - revealT * 3.8 : isIgnite ? 8.6 : 11.4;
    const goalZ = getResponsiveCameraZ(camera.aspect, baseZ);
    const goalY = isReveal ? 1.9 + revealT * 0.35 : isIgnite ? 1.65 : 1.48;
    const goalX = Math.sin(tSec * 0.45) * 0.24 * (1 - revealT);

    camera.position.x = THREE.MathUtils.damp(camera.position.x, goalX, 2.2, dt);
    camera.position.y = THREE.MathUtils.damp(camera.position.y, goalY, 2.2, dt);
    camera.position.z = THREE.MathUtils.damp(camera.position.z, goalZ, 2.0, dt);
    camera.lookAt(0, 2.55, -4.5);

    renderer.render(scene, camera);
    rafId = scheduleNextFrame(tick);
  };

  renderer.render(scene, camera);
  rafId = scheduleNextFrame(tick);

  return {
    skip: finish,
    dispose: () => {
      if (disposed) return;
      disposed = true;
      window.removeEventListener('resize', onResize);
      window.cancelAnimationFrame(rafId);
      window.clearTimeout(paceTimer);
      disposables.forEach((d) => d.dispose());
      renderer.dispose();
      renderer.domElement.remove();
    },
  };
}
