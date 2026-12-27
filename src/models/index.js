// Models system: animated box-built mobs with procedural 16x16 skins, dropped/held item meshes,
// break-crack overlay, block-break particles and projectiles. See ARCHITECTURE.md ("Models").
import * as THREE from 'three';
import { MOBS } from '../data/mobs.js';
import { createMobModel } from './mobBuilder.js';
import { SPECIES } from './mobModels.js';
import { ItemGeometries, resolveItem } from './itemMeshes.js';
import { createHeld, createCrack, createArrowMesh, ParticleBurst, particleKey, makeArmAssets } from './props.js';
import { skinBox } from './skins.js';

const MIN_LIGHT = 0.3;
const HURT = [1, 0.42, 0.42];
const FLASH = [2.4, 2.4, 2.4];

export class Models {
  constructor(game) {
    this.game = game;
    this.mobAssets = new Map();
    this.itemGeo = new ItemGeometries(this);
    this._particleGeos = new Map();
    this._mobMats = [];
    this._bursts = [];
    this._brightness = -1;
    this.brightness = 1;
    this.species = Object.keys(SPECIES);

    this.dropMat = new THREE.MeshBasicMaterial({ vertexColors: true, alphaTest: 0.5, side: THREE.DoubleSide });
    this.heldMat = new THREE.MeshBasicMaterial({ vertexColors: true, alphaTest: 0.5, transparent: true, side: THREE.DoubleSide });
    this.solidMat = new THREE.MeshBasicMaterial({ vertexColors: true });
    this._arm = null;
    this._bindAtlas();
  }

  _bindAtlas() {
    const atlas = this.game.textures?.atlas ?? null;
    if (this.dropMat.map !== atlas) {
      this.dropMat.map = atlas; this.heldMat.map = atlas;
      this.dropMat.needsUpdate = true; this.heldMat.needsUpdate = true;
    }
  }

  init() {
    this._bindAtlas();
    this.game.models = this;
  }

  /** Hit-box [width, height] for a species, from the mob registry. */
  mobSize(species, def) { return MOBS[species]?.size ?? [0.6, 1.8]; }

  registerMobMaterial(mat, kind, glow) {
    this._mobMats.push({ mat, kind, glow });
    this._tintMobMaterial(this._mobMats[this._mobMats.length - 1]);
  }

  _tintMobMaterial(e) {
    const b = this.brightness, k = e.kind === 'hurt' ? HURT : e.kind === 'flash' ? FLASH : [1, 1, 1];
    const g = e.glow ? 1 : b;
    e.mat.color.setRGB(k[0] * g, k[1] * g, k[2] * g, THREE.LinearSRGBColorSpace);
  }

  // ---------- mobs ----------
  /** Species -> MobModel `{ object, height, width, setState, lookAt, update, dispose }`; null for unknown species. */
  createMob(species) {
    return createMobModel(this, species);
  }

  // ---------- items ----------
  /** Small (~0.25 m) item mesh centred on its origin: mini cube for blocks, extruded sprite otherwise. */
  createDropMesh(itemId) {
    const e = this.itemGeo.forDrop(itemId);
    if (!e) return null;
    const m = new THREE.Mesh(e.geo, this.dropMat);
    m.name = 'drop';
    return m;
  }

  /** First-person item (+ empty-hand arm for null/0). Attach to the camera; `userData.swing()` plays the swing. */
  createHeldItem(itemId) { return createHeld(this, itemId); }

  /** Thrown item cube (snowball, ender_pearl, egg, ...) facing-independent, ~0.22 m. */
  createProjectile(itemId, size = 0.22) {
    const g = this.itemGeo.forProjectile(itemId, size);
    if (!g) return null;
    return new THREE.Mesh(g, this.dropMat);
  }
  createSnowball() { return this.createProjectile('snowball'); }
  createPearl() { return this.createProjectile('ender_pearl'); }
  createEgg() { return this.createProjectile('egg'); }

  /** Arrow along +Z, centred on its midpoint, 0.62 m long. */
  createArrow() { return createArrowMesh(this); }

  // ---------- block feedback ----------
  /** `{ mesh, setStage(0..9 | -1), setBlock(x,y,z) }` crack overlay; add `mesh` to the scene once. */
  createCrackMesh() { return createCrack(this); }

  /**
   * Break particles sampled from a block/item texture. Returns `{ object, update(dt) -> alive }`;
   * the caller adds `object` to the scene and removes it when update() returns false (or use `burst()`).
   */
  createParticleBurst(blockOrItemId, pos, count = 14, opts) {
    const key = particleKey(blockOrItemId);
    if (!key || !this.game.textures?.uv) return { object: new THREE.Group(), update: () => false, dispose() {} };
    return new ParticleBurst(this, key, pos, count, opts);
  }

  /** Fire-and-forget burst that this system adds to the scene and ticks itself. */
  burst(blockOrItemId, pos, count = 14, opts) {
    const b = this.createParticleBurst(blockOrItemId, pos, count, opts);
    this.game.scene.add(b.object);
    this._bursts.push(b);
    return b;
  }

  armGeo() {
    if (!this._armGeo) this._armGeo = skinBox(0.2, 0.2, 0.7, 'std');
    return this._armGeo;
  }
  get armMat() {
    if (!this._armMat) {
      const t = makeArmAssets().texture();
      this._armMat = new THREE.MeshBasicMaterial({ map: t, vertexColors: true, transparent: true });
    }
    return this._armMat;
  }

  // ---------- per-frame ----------
  update(dt) {
    this._bindAtlas();
    const day = this.game.env?.daylight;
    if (typeof day === 'number') {
      const b = MIN_LIGHT + (1 - MIN_LIGHT) * Math.min(1, Math.max(0, day));
      if (Math.abs(b - this.brightness) > 0.004) {
        this.brightness = b;
        for (const e of this._mobMats) this._tintMobMaterial(e);
        this.dropMat.color.setScalar(b); this.solidMat.color.setScalar(b);
      }
    }
    for (let i = this._bursts.length - 1; i >= 0; i--) {
      if (!this._bursts[i].update(dt)) {
        this._bursts[i].dispose();
        this._bursts.splice(i, 1);
      }
    }
  }

  dispose() {
    for (const e of this._mobMats) e.mat.dispose();
    this.itemGeo.dispose();
    for (const l of this._particleGeos.values()) for (const g of l) g.dispose();
    for (const b of this._bursts) b.dispose();
  }
}

export { resolveItem };
