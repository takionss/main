// GLB/GLTF 3D Model Loader for Battle Arena
// Supports rigged character models with AnimationMixer and graceful fallback
// to the procedural PBR soldier when no external .glb asset is present.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import * as SkeletonUtils from 'three/addons/utils/SkeletonUtils.js';

export const DEFAULT_SOLDIER_GLB = './assets/models/soldier.glb';

const loader = new GLTFLoader();
let cachedSoldierAsset = null;
let loadPromise = null;

/**
 * Loads and caches a GLB soldier model.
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
        // Normalize shadows and PBR material response
        root.traverse((child) => {
          if (child.isMesh) {
            child.castShadow = true;
            child.receiveShadow = true;
            if (child.material && child.material.isMeshStandardMaterial) {
              child.material.envMapIntensity = 1.0;
            }
          }
        });
        // Auto-scale to ~1.75m human height
        const box = new THREE.Box3().setFromObject(root);
        const height = box.max.y - box.min.y;
        if (height > 0.01) {
          const scale = 1.75 / height;
          root.scale.setScalar(scale);
          root.position.y = -box.min.y * scale;
        }
        cachedSoldierAsset = {
          scene: root,
          animations: gltf.animations || [],
        };
        resolve(cachedSoldierAsset);
      },
      undefined,
      () => {
        // Silently fall back to procedural PBR soldier if .glb is not yet uploaded
        loadPromise = null;
        resolve(null);
      }
    );
  });

  return loadPromise;
}

/**
 * Clones a loaded GLB soldier asset with its own AnimationMixer and
 * automatically detects idle / walk / run / aim clips by name.
 */
export function instantiateSoldierGLB(asset) {
  if (!asset || !asset.scene) return null;

  const clone = SkeletonUtils.clone(asset.scene);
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

  // Fallback to first available clip as idle
  if (!actions.idle && asset.animations.length > 0) {
    actions.idle = mixer.clipAction(asset.animations[0]);
  }

  // Locate right-hand bone for weapon attachment (supports Mixamo / standard rigs)
  let rightHandBone = null;
  clone.traverse((obj) => {
    if (!rightHandBone && obj.isBone) {
      const bn = obj.name.toLowerCase();
      if (bn.includes('righthand') || bn.includes('hand_r') || bn.includes('r_hand')) {
        rightHandBone = obj;
      }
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

  function attachWeapon(weaponContainer) {
    if (!rightHandBone || !weaponContainer) return false;
    rightHandBone.add(weaponContainer);
    // Align weapon forward relative to Mixamo RightHand bone local space
    weaponContainer.position.set(0.02, 0.08, 0.02);
    weaponContainer.rotation.set(-Math.PI / 2, 0, 0);
    return true;
  }

  if (actions.idle) play('idle', 0);

  return { root: clone, mixer, actions, play, updateMotion, rightHandBone, attachWeapon, get activeName() { return activeName; } };
}
