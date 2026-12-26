// Procedural PBR Texture & Outdoor IBL Generator for Battle Arena
// Zero external dependencies; works offline and on mobile devices.
import * as THREE from 'three';

function makeCanvas(size = 256) {
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  return c;
}

function configureTexture(canvas, isColor = true, repeat = 1) {
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeat, repeat);
  if (isColor) tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return tex;
}

function seededNoise(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

/**
 * Generates an outdoor sky-and-ground PMREM environment map for realistic
 * reflections on weapons, helmets, vehicles, and metallic surfaces.
 */
export function createOutdoorIBL(renderer) {
  const pmrem = new THREE.PMREMGenerator(renderer);
  pmrem.compileEquirectangularShader();

  const w = 512, h = 256;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');

  // Sky-to-horizon-to-ground gradient
  const grad = ctx.createLinearGradient(0, 0, 0, h);
  grad.addColorStop(0.0, '#2a5f9e');   // Zenith blue
  grad.addColorStop(0.32, '#6ea4d4');  // Mid sky
  grad.addColorStop(0.49, '#dbe8f0');  // Bright atmospheric horizon
  grad.addColorStop(0.51, '#6f7356');  // Distant olive-grey ground
  grad.addColorStop(0.75, '#464d33');  // Mid ground bounce
  grad.addColorStop(1.0, '#2b301f');   // Dark earth nadir
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, w, h);

  // Soft sun highlight lobe in the upper sky
  const sunGrad = ctx.createRadialGradient(w * 0.72, h * 0.24, 2, w * 0.72, h * 0.24, 70);
  sunGrad.addColorStop(0.0, 'rgba(255, 250, 232, 0.95)');
  sunGrad.addColorStop(0.3, 'rgba(255, 244, 214, 0.45)');
  sunGrad.addColorStop(1.0, 'rgba(255, 244, 214, 0.0)');
  ctx.fillStyle = sunGrad;
  ctx.fillRect(0, 0, w, h);

  // Subtle cloud bands near the horizon
  const rand = seededNoise(1337);
  ctx.fillStyle = 'rgba(255, 255, 255, 0.16)';
  for (let i = 0; i < 24; i++) {
    const cx = rand() * w;
    const cy = h * (0.28 + rand() * 0.18);
    const rw = 24 + rand() * 64;
    const rh = 4 + rand() * 10;
    ctx.beginPath();
    ctx.ellipse(cx, cy, rw, rh, 0, 0, Math.PI * 2);
    ctx.fill();
  }

  const equirect = new THREE.CanvasTexture(canvas);
  equirect.mapping = THREE.EquirectangularReflectionMapping;
  equirect.colorSpace = THREE.SRGBColorSpace;
  equirect.needsUpdate = true;

  const envRT = pmrem.fromEquirectangular(equirect);
  equirect.dispose();
  pmrem.dispose();
  return envRT.texture;
}

/**
 * Generates military camouflage fabric PBR maps (albedo, bump, roughness).
 */
export function createCamoPBR(baseHex = 0x3d5c3d, size = 256) {
  const baseColor = new THREE.Color(baseHex);
  const r = Math.round(baseColor.r * 255);
  const g = Math.round(baseColor.g * 255);
  const b = Math.round(baseColor.b * 255);
  const rand = seededNoise(baseHex ^ 0x9e3779b9);

  const albedoC = makeCanvas(size);
  const actx = albedoC.getContext('2d');
  actx.fillStyle = `rgb(${r},${g},${b})`;
  actx.fillRect(0, 0, size, size);

  const palette = [
    `rgba(${Math.max(0, r - 28)},${Math.max(0, g - 24)},${Math.max(0, b - 28)},0.85)`,
    `rgba(${Math.min(255, r + 24)},${Math.min(255, g + 18)},${Math.max(0, b - 10)},0.70)`,
    `rgba(${Math.max(0, r - 40)},${Math.max(0, g - 35)},${Math.max(0, b - 35)},0.65)`,
    `rgba(82, 74, 52, 0.55)`
  ];

  // Organic camo blotches
  for (let i = 0; i < 42; i++) {
    actx.fillStyle = palette[i % palette.length];
    const cx = rand() * size;
    const cy = rand() * size;
    const rw = 12 + rand() * 34;
    const rh = 8 + rand() * 24;
    actx.beginPath();
    actx.ellipse(cx, cy, rw, rh, rand() * Math.PI, 0, Math.PI * 2);
    actx.fill();
  }

  // Fine cloth weave
  const bumpC = makeCanvas(size);
  const bctx = bumpC.getContext('2d');
  bctx.fillStyle = '#808080';
  bctx.fillRect(0, 0, size, size);

  const roughC = makeCanvas(size);
  const rctx = roughC.getContext('2d');
  rctx.fillStyle = '#d8d8d8'; // ~0.85 matte fabric
  rctx.fillRect(0, 0, size, size);

  for (let y = 0; y < size; y += 2) {
    const shade = (y % 4 === 0) ? 148 : 108;
    bctx.fillStyle = `rgb(${shade},${shade},${shade})`;
    bctx.fillRect(0, y, size, 1);
  }
  for (let x = 0; x < size; x += 2) {
    bctx.fillStyle = (x % 4 === 0) ? 'rgba(255,255,255,0.18)' : 'rgba(0,0,0,0.18)';
    bctx.fillRect(x, 0, 1, size);
  }

  // Subtle dark dirt/wear speckles in albedo and roughness
  for (let i = 0; i < 600; i++) {
    const px = rand() * size;
    const py = rand() * size;
    const alpha = 0.04 + rand() * 0.08;
    actx.fillStyle = `rgba(20, 18, 12, ${alpha})`;
    actx.fillRect(px, py, 2, 2);
    const rv = 195 + Math.floor(rand() * 55);
    rctx.fillStyle = `rgb(${rv},${rv},${rv})`;
    rctx.fillRect(px, py, 3, 3);
  }

  return {
    map: configureTexture(albedoC, true, 1),
    bumpMap: configureTexture(bumpC, false, 2),
    roughnessMap: configureTexture(roughC, false, 1),
  };
}

/**
 * Generates brushed gunmetal PBR maps for firearms and tactical gear.
 */
export function createGunmetalPBR(size = 256) {
  const rand = seededNoise(42069);

  const albedoC = makeCanvas(size);
  const actx = albedoC.getContext('2d');
  actx.fillStyle = '#26292e';
  actx.fillRect(0, 0, size, size);

  const bumpC = makeCanvas(size);
  const bctx = bumpC.getContext('2d');
  bctx.fillStyle = '#808080';
  bctx.fillRect(0, 0, size, size);

  const roughC = makeCanvas(size);
  const rctx = roughC.getContext('2d');
  rctx.fillStyle = '#707070'; // ~0.44 semi-gloss gunmetal
  rctx.fillRect(0, 0, size, size);

  // Horizontal brushed grain & micro scratches
  for (let i = 0; i < 500; i++) {
    const y = rand() * size;
    const x = rand() * size;
    const len = 10 + rand() * 60;
    const bright = rand() > 0.5;
    actx.fillStyle = bright ? 'rgba(130, 140, 150, 0.08)' : 'rgba(10, 12, 15, 0.14)';
    actx.fillRect(x, y, len, 1);

    bctx.fillStyle = bright ? 'rgba(220,220,220,0.16)' : 'rgba(40,40,40,0.18)';
    bctx.fillRect(x, y, len, 1);

    rctx.fillStyle = bright ? 'rgba(65,65,65,0.25)' : 'rgba(155,155,155,0.20)';
    rctx.fillRect(x, y, len, 1.5);
  }

  // Edge wear specks
  for (let i = 0; i < 180; i++) {
    const x = rand() * size;
    const y = rand() * size;
    actx.fillStyle = 'rgba(160, 168, 178, 0.10)';
    actx.fillRect(x, y, 2, 1);
  }

  return {
    map: configureTexture(albedoC, true, 1),
    bumpMap: configureTexture(bumpC, false, 1),
    roughnessMap: configureTexture(roughC, false, 1),
  };
}

/**
 * Generates weathered concrete PBR maps for buildings and cover walls.
 */
export function createConcretePBR(size = 256, repeat = 2) {
  const rand = seededNoise(7771);

  const albedoC = makeCanvas(size);
  const actx = albedoC.getContext('2d');
  actx.fillStyle = '#8b8d87';
  actx.fillRect(0, 0, size, size);

  const bumpC = makeCanvas(size);
  const bctx = bumpC.getContext('2d');
  bctx.fillStyle = '#808080';
  bctx.fillRect(0, 0, size, size);

  const roughC = makeCanvas(size);
  const rctx = roughC.getContext('2d');
  rctx.fillStyle = '#e0e0e0'; // matte concrete
  rctx.fillRect(0, 0, size, size);

  // Subtle blotchy weathering patches
  for (let i = 0; i < 65; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const rad = 10 + rand() * 35;
    const shade = rand() > 0.5 ? 'rgba(195,198,190,0.08)' : 'rgba(65,68,60,0.10)';
    actx.fillStyle = shade;
    actx.beginPath();
    actx.arc(x, y, rad, 0, Math.PI * 2);
    actx.fill();
  }

  // Fine aggregate grit
  for (let i = 0; i < 2200; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const v = 90 + Math.floor(rand() * 90);
    actx.fillStyle = `rgba(${v},${v},${v - 4},0.16)`;
    actx.fillRect(x, y, 2, 2);

    const bv = 70 + Math.floor(rand() * 115);
    bctx.fillStyle = `rgb(${bv},${bv},${bv})`;
    bctx.fillRect(x, y, 2, 2);
  }

  return {
    map: configureTexture(albedoC, true, repeat),
    bumpMap: configureTexture(bumpC, false, repeat),
    roughnessMap: configureTexture(roughC, false, repeat),
  };
}

/**
 * Generates wood grain PBR maps for crates, doors, and rifle stocks.
 */
export function createWoodPBR(baseHex = 0x6d4c2f, size = 256) {
  const c = new THREE.Color(baseHex);
  const r = Math.round(c.r * 255);
  const g = Math.round(c.g * 255);
  const b = Math.round(c.b * 255);
  const rand = seededNoise(baseHex ^ 0x517cc1b7);

  const albedoC = makeCanvas(size);
  const actx = albedoC.getContext('2d');
  actx.fillStyle = `rgb(${r},${g},${b})`;
  actx.fillRect(0, 0, size, size);

  const bumpC = makeCanvas(size);
  const bctx = bumpC.getContext('2d');
  bctx.fillStyle = '#808080';
  bctx.fillRect(0, 0, size, size);

  for (let y = 0; y < size; y++) {
    const wave = Math.sin(y * 0.14) * 14 + (rand() - 0.5) * 10;
    const nr = Math.max(0, Math.min(255, Math.round(r + wave)));
    const ng = Math.max(0, Math.min(255, Math.round(g + wave * 0.85)));
    const nb = Math.max(0, Math.min(255, Math.round(b + wave * 0.65)));
    actx.fillStyle = `rgb(${nr},${ng},${nb})`;
    actx.fillRect(0, y, size, 1);

    const bv = Math.max(0, Math.min(255, Math.round(128 + wave * 2.2)));
    bctx.fillStyle = `rgb(${bv},${bv},${bv})`;
    bctx.fillRect(0, y, size, 1);
  }

  return {
    map: configureTexture(albedoC, true, 1),
    bumpMap: configureTexture(bumpC, false, 1),
  };
}

/**
 * Shared cached PBR texture library so multiple meshes reuse GPU textures.
 */
let _cachedPBR = null;
export function getSharedPBR() {
  if (_cachedPBR) return _cachedPBR;
  _cachedPBR = {
    gunmetal: createGunmetalPBR(256),
    concrete: createConcretePBR(256, 2),
    wood: createWoodPBR(0x6d4c2f, 256),
    camoMap: new Map(),
  };
  return _cachedPBR;
}

export function getCamoPBR(camoHex = 0x3d5c3d) {
  const lib = getSharedPBR();
  if (!lib.camoMap.has(camoHex)) {
    lib.camoMap.set(camoHex, createCamoPBR(camoHex, 256));
  }
  return lib.camoMap.get(camoHex);
}
