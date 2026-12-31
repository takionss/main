// GLB/GLTF 3D Model Loader for Battle Arena
// Supports rigged character models with AnimationMixer, tier-based styling,
// right-hand weapon attachment, and graceful fallback to procedural PBR soldiers.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import * as SkeletonUtils from 'three/addons/utils/SkeletonUtils.js';

export const DEFAULT_SOLDIER_GLB = './assets/models/soldier.glb';

const loader = new GLTFLoader();
let cachedSoldierAsset = null;
let loadPromise = null;

// Tier-based visual differentiation for AI enemies
const TIER_STYLES = {
  player: null,
  Noob:   { color: 0xc9b993, emissive: 0x000000, emissiveIntensity: 0.0, scaleMult: 0.98 },
  Pro:    { color: 0x5d6e7a, emissive: 0x081018, emissiveIntensity: 0.25, scaleMult: 1.01 },
  Hacker: { color: 0xff2b2b, emissive: 0x660606, emissiveIntensity: 0.85, metalness: 0.72, roughness: 0.28, scaleMult: 1.06 },
};

/**
 * Loads and caches a GLB soldier model (raw unscaled scene + animations).
 * Resolves to { scene, animations } or null if unavailable.
 */
export function loadSoldierGLB(url = DEFAULT_SOLDIER_GLB) {
  if (cachedSoldierAsset) return Promise.resolve(cachedSoldierAsset);
  if (loadPromise) return loadPromise;

  loadPromise = new Promise((resolve) => {
    loader.load(
      url,
      (gltf) => {
        const root = gltf.scene;
        root.traverse((child) => {
          if (child.isMesh) {
            child.castShadow = true;
            child.receiveShadow = true;
            if (child.material && child.material.isMeshStandardMaterial) {
              child.material.envMapIntensity = 1.0;
            }
          }
        });
        cachedSoldierAsset = {
          scene: root,
          animations: gltf.animations || [],
        };
        resolve(cachedSoldierAsset);
      },
      undefined,
      () => {
        // Silently fall back to procedural PBR soldier if .glb is not available
        loadPromise = null;
        resolve(null);
      }
    );
  });

  return loadPromise;
}

/**
 * Clones a loaded GLB soldier asset with its own AnimationMixer,
 * normalized height (~1.62m), optional tier styling, and right-hand weapon attachment.
 */
export function instantiateSoldierGLB(asset, options = {}) {
  if (!asset || !asset.scene) return null;

  const { tier = 'player', targetHeight = 1.62 } = options;
  const style = TIER_STYLES[tier] || null;

  const clone = SkeletonUtils.clone(asset.scene);

  // Apply tier-specific cloned material tint so enemies are visually distinct
  if (style) {
    clone.traverse((child) => {
      if (child.isMesh && child.material) {
        const mat = child.material.clone();
        if (mat.color) mat.color.multiply(new THREE.Color(style.color));
        if (mat.emissive && style.emissive) {
          mat.emissive.setHex(style.emissive);
          mat.emissiveIntensity = style.emissiveIntensity;
        }
        if (style.metalness !== undefined && 'metalness' in mat) mat.metalness = style.metalness;
        if (style.roughness !== undefined && 'roughness' in mat) mat.roughness = style.roughness;
        child.material = mat;
      }
    });
  }

  // Wrap in a group for reliable scaling on SkinnedMesh rigs
  const wrapper = new THREE.Group();
  wrapper.add(clone);
  clone.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(clone);
  const size = new THREE.Vector3();
  box.getSize(size);
  const measuredHeight = size.y;
  const scaleMult = style ? (style.scaleMult || 1.0) : 1.0;

  if (measuredHeight > 0.01 && isFinite(measuredHeight)) {
    const s = (targetHeight / measuredHeight) * scaleMult;
    clone.scale.setScalar(s);
    clone.position.y = -box.min.y * s;
  } else {
    // Safe fallback scale if SkinnedMesh bounds are invalid
    clone.scale.setScalar(0.95 * scaleMult);
  }

  const mixer = new THREE.AnimationMixer(clone);
  const actions = {};

  for (const clip of asset.animations) {
    const n = clip.name.toLowerCase();
    const action = mixer.clipAction(clip);
    if (!actions.idle && (n.includes('idle') || n.includes('stand') || n.includes('breath'))) {
      actions.idle = action;
    } else if (!actions.run && (n.includes('run') || n.includes('sprint'))) {
      actions.run = action;
    } else if (!actions.walk && (n.includes('walk') || n.includes('move'))) {
      actions.walk = action;
    } else if (!actions.aim && (n.includes('aim') || n.includes('shoot') || n.includes('fire'))) {
      actions.aim = action;
    }
  }

  if (!actions.idle && asset.animations.length > 0) {
    actions.idle = mixer.clipAction(asset.animations[0]);
  }

  // Locate hand, arm, forearm, head, and spine bones for gear attachment & combat poses
  let rightHandBone = null;
  let leftArmBone = null;
  let rightArmBone = null;
  let leftForeArmBone = null;
  let rightForeArmBone = null;
  let headBone = null;
  let spineBone = null;
  clone.traverse((obj) => {
    if (!obj.isBone) return;
    const bn = obj.name.toLowerCase();
    if (!rightHandBone && (bn.includes('righthand') || bn.includes('hand_r') || bn.includes('r_hand'))) {
      rightHandBone = obj;
    } else if (!leftForeArmBone && (bn.includes('leftforearm') || bn.includes('forearm_l') || bn.includes('l_forearm'))) {
      leftForeArmBone = obj;
    } else if (!rightForeArmBone && (bn.includes('rightforearm') || bn.includes('forearm_r') || bn.includes('r_forearm'))) {
      rightForeArmBone = obj;
    } else if (!leftArmBone && (bn.includes('leftarm') || bn.includes('upperarm_l') || bn.includes('l_upperarm'))) {
      leftArmBone = obj;
    } else if (!rightArmBone && (bn.includes('rightarm') || bn.includes('upperarm_r') || bn.includes('r_upperarm'))) {
      rightArmBone = obj;
    } else if (!headBone && bn.includes('head') && !bn.includes('top') && !bn.includes('end')) {
      headBone = obj;
    } else if (!spineBone && (bn.includes('spine2') || bn.includes('spine1') || bn.includes('chest') || bn === 'spine')) {
      spineBone = obj;
    }
  });

  let activeAction = null;
  let activeName = null;
  function play(name, fade = 0.2) {
    const next = actions[name] || actions.idle;
    if (!next || next === activeAction) return;
    if (activeAction) activeAction.fadeOut(fade);
    next.reset().fadeIn(fade).play();
    activeAction = next;
    activeName = name;
  }

  function updateMotion(speed, dt) {
    if (speed >= 4.5 && actions.run) {
      play('run', 0.18);
    } else if (speed >= 0.08 && actions.walk) {
      play('walk', 0.18);
    } else if (actions.idle) {
      play('idle', 0.22);
    }
    mixer.update(dt);
  }

  function _compensateBoneScale(bone, child, desiredWorldScale = 1.0) {
    bone.updateMatrixWorld(true);
    const ws = new THREE.Vector3();
    bone.getWorldScale(ws);
    const avg = (Math.abs(ws.x) + Math.abs(ws.y) + Math.abs(ws.z)) / 3;
    if (avg > 0.0001 && isFinite(avg)) {
      child.scale.setScalar(desiredWorldScale / avg);
    } else {
      child.scale.setScalar(desiredWorldScale);
    }
  }

  function attachWeapon(weaponContainer) {
    if (!rightHandBone || !weaponContainer) return false;
    rightHandBone.add(weaponContainer);
    _compensateBoneScale(rightHandBone, weaponContainer, 1.0);
    // Shift forward along hand and flip 180 deg so magazine points down & scope points up
    weaponContainer.position.set(0, 10, -2);
    weaponContainer.rotation.set(Math.PI / 2, Math.PI, 0);
    return true;
  }

  function attachHelmet(helmetGroup) {
    if (!headBone || !helmetGroup) return false;
    headBone.add(helmetGroup);
    _compensateBoneScale(headBone, helmetGroup, 0.58);
    helmetGroup.position.set(0, 12.5, 0.5);
    helmetGroup.rotation.set(0.06, 0, 0);
    return true;
  }

  function attachBackpack(backpackGroup) {
    if (!spineBone || !backpackGroup) return false;
    spineBone.add(backpackGroup);
    _compensateBoneScale(spineBone, backpackGroup, 0.85);
    backpackGroup.position.set(0, 10, -16);
    backpackGroup.rotation.set(0, 0, 0);
    return true;
  }

  if (actions.idle) play('idle', 0);

  return { root: wrapper, mixer, actions, play, updateMotion, rightHandBone, leftArmBone, rightArmBone, leftForeArmBone, rightForeArmBone, headBone, spineBone, attachWeapon, attachHelmet, attachBackpack, get activeName() { return activeName; } };
}

// Per-weapon and throwable/ammo GLB configuration
// Files placed under ./assets/models/weapons/ are automatically loaded and normalized.
export const WEAPON_GLB_MAP = {
  '권총':     { url: './assets/models/weapons/pistol.glb',        targetLength: 0.28 },
  '샷건':     { url: './assets/models/weapons/shotgun.glb',       targetLength: 0.88 },
  '돌격소총': { url: './assets/models/weapons/rifle.glb',         targetLength: 0.84 },
  '저격총':   { url: './assets/models/weapons/sniper.glb',        targetLength: 1.08 },
  'grenade':  { url: './assets/models/weapons/grenade.glb',       targetLength: 0.14 },
  'smoke':    { url: './assets/models/weapons/smoke_grenade.glb', targetLength: 0.16 },
  'ammo':     { url: './assets/models/weapons/ammo.glb',          targetLength: 0.24 },
};

const weaponAssetCache = new Map();
const weaponLoadPromises = new Map();

export function loadWeaponGLB(weaponKey) {
  const cfg = WEAPON_GLB_MAP[weaponKey];
  if (!cfg) return Promise.resolve(null);
  if (weaponAssetCache.has(weaponKey)) return Promise.resolve(weaponAssetCache.get(weaponKey));
  if (weaponLoadPromises.has(weaponKey)) return weaponLoadPromises.get(weaponKey);

  const p = new Promise((resolve) => {
    loader.load(
      cfg.url,
      (gltf) => {
        const root = gltf.scene;
        root.traverse((child) => {
          if (child.isMesh) {
            child.castShadow = true;
            child.receiveShadow = true;
            if (child.material && child.material.isMeshStandardMaterial) {
              child.material.envMapIntensity = 1.1;
            }
          }
        });
        const box = new THREE.Box3().setFromObject(root);
        const size = new THREE.Vector3();
        box.getSize(size);
        const maxDim = Math.max(size.x, size.y, size.z);
        if (maxDim > 0.001 && isFinite(maxDim)) {
          const s = cfg.targetLength / maxDim;
          root.scale.setScalar(s);
        }
        weaponAssetCache.set(weaponKey, root);
        resolve(root);
      },
      undefined,
      () => {
        weaponLoadPromises.delete(weaponKey);
        resolve(null);
      }
    );
  });

  weaponLoadPromises.set(weaponKey, p);
  return p;
}

export async function instantiateWeaponGLB(weaponKey) {
  const base = await loadWeaponGLB(weaponKey);
  if (!base) return null;
  const clone = base.clone(true);
  clone.userData = { weaponName: weaponKey, isGLB: true };
  return clone;
}

