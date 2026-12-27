// Builds animated MobModel instances from the species definitions in mobModels.js.
// Geometry, skins and materials are cached per species; instances only own their pivot groups.
import * as THREE from 'three';
import { Skin, skinBox } from './skins.js';
import { SPECIES } from './mobModels.js';

const HURT = [1, 0.32, 0.32];
const FLASH = [2.4, 2.4, 2.4];
const TIP_TIME = 0.4, FADE_START = 0.35, FADE_TIME = 0.55;
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);

class SpeciesAssets {
  constructor(models, species, def) {
    this.def = def;
    this.skins = {};
    this.geos = {};
    for (const [id, sd] of Object.entries(def.skins)) {
      const sk = new Skin(`${species}:${id}`, sd.layout);
      sd.paint(sk);
      const map = sk.texture();
      const mk = (kind) => {
        const m = new THREE.MeshBasicMaterial({ map, vertexColors: true, alphaTest: sd.glow ? 0.5 : 0 });
        models.registerMobMaterial(m, kind, !!sd.glow);
        return m;
      };
      this.skins[id] = { map, glow: !!sd.glow, layout: sd.layout, mats: { normal: mk('normal'), hurt: mk('hurt'), flash: mk('flash') } };
    }
    for (const p of def.parts) {
      const skin = p.skin ?? p.id;
      if (!this.skins[skin]) throw new Error(`mob ${species}: part ${p.id} has no skin ${skin}`);
      const s = p.size, inf = (p.inflate ?? 0) * 2, o = p.off ?? [0, 0, 0];
      this.geos[p.id] = skinBox((s[0] + inf) / 16, (s[1] + inf) / 16, (s[2] + inf) / 16, this.skins[skin].layout, [o[0] / 16, o[1] / 16, o[2] / 16]);
    }
  }
}

export class MobModel {
  constructor(assets, species, info) {
    const def = assets.def;
    this.species = species;
    this.def = def;
    this.assets = assets;
    this.height = info.size[1];
    this.width = info.size[0];
    this.object = new THREE.Group();
    this.object.name = `mob_${species}`;
    this.rig = new THREE.Group();
    this.object.add(this.rig);
    this.p = {};
    this.meshes = [];
    for (const part of def.parts) {
      const g = new THREE.Group();
      const q = part.pos ?? [0, 0, 0];
      g.position.set(q[0] / 16, q[1] / 16, q[2] / 16);
      if (part.rot) g.rotation.set(part.rot[0], part.rot[1], part.rot[2]);
      (part.parent ? this.p[part.parent] : this.rig).add(g);
      this.p[part.id] = g;
      const skin = assets.skins[part.skin ?? part.id];
      const mesh = new THREE.Mesh(assets.geos[part.id], skin.mats.normal);
      mesh.matrixAutoUpdate = true;
      g.add(mesh);
      this.meshes.push({ mesh, skin });
    }
    this.object.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(this.rig);
    this.bounds = { halfWidth: Math.max(box.max.x, -box.min.x), height: box.max.y, centerY: (box.max.y + box.min.y) / 2 };
    this.object.scale.setScalar(def.scale ?? 1);
    this.modelHeight = box.max.y * (def.scale ?? 1);

    this.s = { speed: 0, attacking: false, hurt: false, dying: false, sleeping: false, charge: 0, aim: 0 };
    this.a = { ph: Math.random() * 6.28, amp: 0, t: Math.random() * 10, atk: 0, env: 0, atkT: 0, aim: 0, speed: 0 };
    this.lookYaw = 0; this.lookPitch = 0; this.tYaw = 0; this.tPitch = 0;
    this.deadT = 0;
    this.matKind = 'normal';
    this.fadeMats = null;
    this.fadeOn = false;
    this.opacity = 1;
    this.alive = true;
    this.update(0);
  }

  /** Set the animation state; call every frame (cheap). */
  setState(s) {
    const t = this.s;
    if (s.speed !== undefined) t.speed = s.speed;
    if (s.attacking !== undefined) t.attacking = !!s.attacking;
    if (s.hurt !== undefined) t.hurt = !!s.hurt;
    if (s.dying !== undefined) t.dying = !!s.dying;
    if (s.sleeping !== undefined) t.sleeping = !!s.sleeping;
    if (s.charge !== undefined) t.charge = s.charge || 0;
    if (s.aim !== undefined) t.aim = s.aim || 0;
  }

  /** Head turn relative to the body (radians). */
  lookAt(yawOffset, pitch) {
    this.tYaw = clamp(yawOffset || 0, -1.1, 1.1);
    this.tPitch = clamp(pitch || 0, -0.7, 0.8);
  }

  _setMats(kind) {
    if (this.matKind === kind || this.fadeOn) return;
    this.matKind = kind;
    for (const { mesh, skin } of this.meshes) mesh.material = skin.mats[kind];
  }

  _startFade() {
    this.fadeOn = true;
    this.fadeMats = new Map();
    for (const { mesh, skin } of this.meshes) {
      let m = this.fadeMats.get(skin);
      if (!m) {
        m = skin.mats.hurt.clone();
        m.transparent = true;
        m.depthWrite = true;
        this.fadeMats.set(skin, m);
      }
      mesh.material = m;
    }
  }

  update(dt) {
    const s = this.s, a = this.a, def = this.def;
    a.t += dt;
    const moving = s.sleeping || s.dying ? 0 : s.speed;
    a.speed = moving;
    a.ph += dt * moving * (def.stride ?? 5);
    const ampT = clamp(moving * 0.7, 0, 1.05);
    a.amp += (ampT - a.amp) * Math.min(1, dt * 10);
    const atkOn = s.attacking && !s.dying;
    if (atkOn) a.atkT += dt;
    a.env += ((atkOn ? 1 : 0) - a.env) * Math.min(1, dt * 12);
    a.atk = a.env * (0.5 + 0.5 * Math.sin(a.atkT * 11));
    a.aim += (s.aim - a.aim) * Math.min(1, dt * 10);

    const k = Math.min(1, dt * 14);
    this.lookYaw += (this.tYaw - this.lookYaw) * k;
    this.lookPitch += ((s.sleeping ? 0.7 : this.tPitch) - this.lookPitch) * k;

    const rig = this.rig;
    if (this.species === 'creeper') {
      const c = clamp(s.charge, 0, 1);
      if (c > 0 || rig.scale.x !== 1) {
        const c4 = c * c * c * c, f = 1 + Math.sin(c * 100) * c * 0.01;
        rig.scale.set((1 + c4 * 0.4) * f, (1 + c4 * 0.1) / f, (1 + c4 * 0.4) * f);
      }
    }
    def.anim(this, a);
    if (this.species !== 'creeper' || true) {
      const lunge = def.lunge ? a.atk * def.lunge : 0;
      rig.position.z = lunge;
    }

    let kind = 'normal';
    if (s.hurt) kind = 'hurt';
    if (s.charge > 0 && Math.floor(s.charge * 20) % 2 === 1) kind = 'flash';
    this._setMats(kind);

    if (s.dying) {
      this.deadT += dt;
      this._death();
    } else if (this.deadT > 0) {
      this.deadT = 0;
      this._death();
    }
  }

  _death() {
    const rig = this.rig, t = this.deadT;
    const k = clamp(t / TIP_TIME, 0, 1), e = k * k * (3 - 2 * k);
    if (this.def.flip) {
      const th = e * Math.PI, cy = this.bounds.centerY;
      rig.rotation.z = th;
      rig.position.set(cy * Math.sin(th), cy - cy * Math.cos(th), rig.position.z);
    } else {
      const th = e * Math.PI / 2, hw = this.bounds.halfWidth;
      rig.rotation.z = th;
      rig.position.set(-hw * (1 - Math.cos(th)), hw * Math.sin(th), rig.position.z);
    }
    if (t > FADE_START) {
      if (!this.fadeOn) this._startFade();
      this.opacity = clamp(1 - (t - FADE_START) / FADE_TIME, 0, 1);
      for (const m of this.fadeMats.values()) m.opacity = this.opacity;
      this.object.visible = this.opacity > 0.01;
    } else if (this.fadeOn) {
      // revived (pooled reuse): restore
      this.fadeOn = false;
      this.matKind = '';
      for (const m of this.fadeMats.values()) m.dispose();
      this.fadeMats = null;
      this.object.visible = true;
      this._setMats('normal');
      rig.rotation.z = 0; rig.position.set(0, 0, 0);
    }
    if (t === 0) { rig.rotation.z = 0; rig.position.set(0, 0, 0); }
  }

  dispose() {
    this.alive = false;
    if (this.fadeMats) for (const m of this.fadeMats.values()) m.dispose();
    this.fadeMats = null;
    this.object.removeFromParent();
  }
}

export function createMobModel(models, species) {
  const def = SPECIES[species];
  if (!def) return null;
  let assets = models.mobAssets.get(species);
  if (!assets) { assets = new SpeciesAssets(models, species, def); models.mobAssets.set(species, assets); }
  return new MobModel(assets, species, { size: models.mobSize(species, def) });
}
