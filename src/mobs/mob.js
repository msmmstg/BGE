import * as THREE from 'three';
import { MOBS } from '../data/mobs.js';
import { BLOCKS } from '../data/blocks.js';
import { ITEM } from '../data/items.js';
import { WATER, LAVA } from './voxel.js';
import { think } from './ai.js';

const GRAVITY = 28;
const JUMP_V = 9;
const MAX_FALL = 40;
const DEATH_TIME = 0.9;
const NO_FALL_DAMAGE = new Set(['chicken', 'spider', 'enderman']);
const FALLBACK_COLORS = {
  pig: 0xf0a8a8, sheep: 0xeeeeee, cow: 0x5a3a24, chicken: 0xf4f4f4, wolf: 0xb8b8b8,
  enderman: 0x151515, zombie: 0x3a8a3a, skeleton: 0xd8d8d0, creeper: 0x3fae3f, spider: 0x2a2020,
};

const approach = (v, target, d) => (v < target ? Math.min(v + d, target) : Math.max(v - d, target));
const angleDiff = (a, b) => {
  let d = (b - a) % (Math.PI * 2);
  if (d > Math.PI) d -= Math.PI * 2;
  else if (d < -Math.PI) d += Math.PI * 2;
  return d;
};

let flameAssets = null;
function getFlameAssets() {
  if (flameAssets) return flameAssets;
  const c = document.createElement('canvas');
  c.width = c.height = 16;
  const g = c.getContext('2d');
  const cols = ['#ffd23a', '#ff9a1e', '#e8531a', '#b3300f'];
  for (let x = 0; x < 16; x++) {
    const h = 5 + Math.floor(((Math.sin(x * 1.7) + Math.sin(x * 0.6 + 1)) * 0.5 + 1) * 5);
    for (let y = 0; y < h; y++) {
      g.fillStyle = cols[Math.min(3, Math.floor((y / h) * 4))];
      g.fillRect(x, 15 - y, 1, 1);
    }
  }
  const map = new THREE.CanvasTexture(c);
  map.magFilter = map.minFilter = THREE.NearestFilter;
  map.generateMipmaps = false;
  map.colorSpace = THREE.SRGBColorSpace;
  flameAssets = {
    geo: new THREE.PlaneGeometry(1, 1),
    mat: new THREE.MeshBasicMaterial({ map, transparent: true, side: THREE.DoubleSide, depthWrite: false }),
  };
  return flameAssets;
}

function fallbackModel(species, def) {
  const [w, h] = def.size;
  const group = new THREE.Group();
  const mat = new THREE.MeshLambertMaterial({ color: FALLBACK_COLORS[species] ?? 0xff00ff });
  const len = w < 0.5 ? w : Math.max(w, def.size[1] < 1.5 && def.kind !== 'hostile' ? w * 1.3 : w);
  const body = new THREE.Mesh(new THREE.BoxGeometry(w, h, len), mat);
  body.position.y = h / 2;
  const nose = new THREE.Mesh(new THREE.BoxGeometry(w * 0.4, w * 0.3, w * 0.3), new THREE.MeshLambertMaterial({ color: 0xffffff }));
  nose.position.set(0, h * 0.75, len / 2 + w * 0.1);
  group.add(body, nose);
  return {
    object: group, height: h, fallback: true,
    setState(s) { mat.emissive.setHex(s.hurt ? 0x661111 : s.charge > 0 && Math.floor(s.charge * 12) % 2 ? 0x888888 : 0); },
    update() {},
    dispose() { body.geometry.dispose(); mat.dispose(); nose.geometry.dispose(); nose.material.dispose(); },
  };
}

let nextId = 1;

export class Mob {
  constructor(game, mobs, species, x, y, z, opts = {}) {
    const def = MOBS[species];
    this.game = game;
    this.mobs = mobs;
    this.voxels = mobs.voxels;
    this.id = nextId++;
    this.species = species;
    this.def = def;
    this.kind = def.kind;
    this.width = def.size[0];
    this.height = def.size[1];
    this.maxHealth = def.hp;
    this.health = def.hp;
    this.position = new THREE.Vector3(x, y, z);
    this.velocity = new THREE.Vector3();
    this.knockX = 0;
    this.knockZ = 0;
    this.yaw = opts.yaw ?? Math.random() * Math.PI * 2;
    this.targetYaw = this.yaw;
    this.headYaw = 0;
    this.headPitch = 0;
    this.moveX = 0;
    this.moveZ = 0;
    this.speedMul = 1;
    this.onGround = false;
    this.inWater = false;
    this.inLava = false;
    this.submerged = false;
    this.wantSwim = false;
    this.climbing = false;
    this.hSpeed = 0;
    this.dead = false;
    this.removed = false;
    this.deathTimer = 0;
    this.persistent = !!opts.persistent;
    this.noAI = !!opts.noAI;
    this.noBurn = !!opts.noBurn;
    this.age = 0;
    this.hurtFlash = 0;
    this.iframes = 0;
    this.lastDamage = 0;
    this.burning = 0;
    this.burnTick = 0;
    this.fallPeak = y;
    this.envTimer = Math.random() * 0.25;
    this.exposed = false;
    this.stepDist = 0;
    this.lastAttacker = null;
    this.threatX = 0;
    this.threatZ = 0;
    // AI scratch
    this.ai = {
      state: 'idle', timer: 1 + Math.random() * 3, thinkTimer: Math.random() * 0.2, fleeTimer: 0, angry: 0,
      attackCd: 0, sound: 2 + Math.random() * 8, detour: 0, detourTimer: 0, los: false, losTimer: 0,
      fuse: 0, fusing: false, aim: 0, shootCd: 1 + Math.random() * 2, strafe: Math.random() < 0.5 ? 1 : -1,
      strafeTimer: 0, stuckTimer: 0, lastX: x, lastZ: z, teleportCd: 5 + Math.random() * 10, tx: 0, tz: 0,
      lungeCd: 2, attackAnim: 0, targetSeen: false,
    };
    this.modelState = { speed: 0, attacking: false, hurt: false, dying: false, sleeping: false, charge: 0, aim: 0 };

    this.root = new THREE.Group();
    this.model = null;
    try {
      this.model = game.models?.createMob?.(species) ?? null;
    } catch (e) {
      console.warn('[mobs] createMob failed for', species, e);
    }
    if (!this.model?.object) this.model = fallbackModel(species, def);
    this.root.add(this.model.object);
    this.flame = null;
    this.syncTransform();
    game.scene?.add(this.root);
  }

  get alive() { return !this.dead && !this.removed; }
  get eyeY() { return this.position.y + this.height * 0.9; }

  // --- damage ---------------------------------------------------------------

  // Called by Player: mob.hurt(damage, dir /* from attacker to mob */, 'player' | Mob | species)
  hurt(amount, dir = null, attacker = null) {
    if (this.dead || this.removed || !(amount > 0)) return false;
    if (this.iframes > 0 && amount <= this.lastDamage) return false;
    this.iframes = 0.4;
    this.lastDamage = amount;
    this.health -= amount;
    this.hurtFlash = 0.4;
    this.lastAttacker = attacker;

    let kx = dir?.x ?? 0, kz = dir?.z ?? 0;
    const apos = attacker === 'player' ? this.game.player?.position : attacker?.position;
    if (!dir && apos) { kx = this.position.x - apos.x; kz = this.position.z - apos.z; }
    const kl = Math.hypot(kx, kz);
    if (kl > 1e-4) {
      this.knockX = (kx / kl) * 6;
      this.knockZ = (kz / kl) * 6;
    }
    if (this.onGround || this.inWater) this.velocity.y = Math.max(this.velocity.y, 5);
    if (apos) { this.threatX = apos.x; this.threatZ = apos.z; }
    else { this.threatX = this.position.x - kx; this.threatZ = this.position.z - kz; }

    this.game.events.emit('mobHurt', { mob: this, amount, attacker, pos: this.position });
    this.reactToHurt(attacker);
    if (this.health <= 0) this.die(attacker);
    return true;
  }

  // Environmental damage: no knockback.
  harm(amount, source) {
    if (this.dead || this.removed) return;
    this.health -= amount;
    this.hurtFlash = 0.3;
    this.game.events.emit('mobHurt', { mob: this, amount, source, pos: this.position });
    if (this.kind === 'passive') this.ai.fleeTimer = Math.max(this.ai.fleeTimer, 3);
    if (this.health <= 0) this.die(source);
  }

  reactToHurt(attacker) {
    const ai = this.ai;
    if (this.kind === 'passive') {
      ai.fleeTimer = 6;
      ai.state = 'flee';
    } else if (attacker === 'player' || attacker?.species) {
      ai.angry = Math.max(ai.angry, 30);
      if (this.species === 'wolf') this.mobs.provokeNearby(this, 'wolf', 16);
      if (this.species === 'enderman' && Math.random() < 0.5) this.teleport(10);
    }
  }

  die(source) {
    if (this.dead) return;
    this.dead = true;
    this.deathTimer = 0;
    this.health = 0;
    this.moveX = this.moveZ = 0;
    this.ai.fusing = false;
    this.ai.fuse = 0;
    this.burning = 0;
    this.dropLoot();
    this.game.events.emit('mobDeath', { mob: this, source, pos: this.position });
  }

  dropLoot() {
    const drops = this.game.drops;
    if (!drops?.spawn) return;
    const p = this.position;
    for (const [name, min, max] of this.def.drops) {
      const id = ITEM[name];
      const count = min + Math.floor(Math.random() * (max - min + 1));
      if (id === undefined || count <= 0) continue;
      drops.spawn(id, count, { x: p.x, y: p.y + this.height * 0.5, z: p.z }, {
        x: (Math.random() - 0.5) * 2, y: 3 + Math.random() * 2, z: (Math.random() - 0.5) * 2,
      });
    }
  }

  burn(seconds) {
    if (this.noBurn || this.inWater) return;
    this.burning = Math.max(this.burning, seconds);
  }

  // --- movement -------------------------------------------------------------

  setMove(dx, dz, speedMul = 1) {
    const l = Math.hypot(dx, dz);
    if (l < 1e-5) { this.moveX = this.moveZ = 0; return; }
    this.moveX = dx / l;
    this.moveZ = dz / l;
    this.speedMul = speedMul;
    this.targetYaw = Math.atan2(this.moveX, this.moveZ);
  }

  stop() { this.moveX = this.moveZ = 0; }

  faceToward(x, z) {
    this.targetYaw = Math.atan2(x - this.position.x, z - this.position.z);
  }

  teleport(range) {
    const p = this.position;
    for (let i = 0; i < 16; i++) {
      const x = p.x + (Math.random() * 2 - 1) * range;
      const z = p.z + (Math.random() * 2 - 1) * range;
      if (this.teleportTo(x, z, p.y + 8)) return true;
    }
    return false;
  }

  teleportTo(x, z, fromY) {
    const v = this.voxels;
    if (!v.loaded(x, z)) return false;
    const y = v.floorBelow(x, z, fromY, 20);
    if (Number.isNaN(y) || v.collides(x, y + 0.01, z, this.width, this.height) || v.liquid(Math.floor(x), Math.floor(y), Math.floor(z))) return false;
    this.game.events.emit('mobSound', { species: this.species, type: 'teleport', mob: this, pos: { x: this.position.x, y: this.position.y, z: this.position.z } });
    this.position.set(x, y + 0.01, z);
    this.velocity.set(0, 0, 0);
    this.knockX = this.knockZ = 0;
    this.fallPeak = y;
    this.game.events.emit('mobSound', { species: this.species, type: 'teleport', mob: this, pos: this.position });
    return true;
  }

  moveAxis(axis, d) {
    if (d === 0) return false;
    const p = this.position, w = this.width, h = this.height, v = this.voxels;
    const n = Math.max(1, Math.ceil(Math.abs(d) / 0.4));
    const sd = d / n;
    for (let i = 0; i < n; i++) {
      const ox = p.x, oy = p.y, oz = p.z;
      if (axis === 0) p.x += sd; else if (axis === 1) p.y += sd; else p.z += sd;
      if (!v.collides(p.x, p.y, p.z, w, h)) continue;
      if (axis === 1) {
        if (sd < 0) { p.y = Math.floor(oy + sd) + 1; this.onGround = true; }
        else p.y = Math.ceil(oy + sd + h) - 1 - h - 1e-3;
        if (v.collides(p.x, p.y, p.z, w, h)) p.y = oy;
      } else { p.x = ox; p.z = oz; }
      return true;
    }
    return false;
  }

  physics(dt) {
    const p = this.position, vel = this.velocity, v = this.voxels;
    // Unstick if embedded in a block.
    if (v.collides(p.x, p.y, p.z, this.width, this.height)) {
      for (let i = 0; i < 6 && v.collides(p.x, p.y, p.z, this.width, this.height); i++) p.y += 0.5;
    }
    const liquid = this.inWater || this.inLava;
    const wasOnGround = this.onGround;
    const moving = this.moveX !== 0 || this.moveZ !== 0;
    const sp = this.def.speed * this.speedMul * (liquid ? 0.6 : 1) * (this.dead ? 0 : 1);
    const accel = (wasOnGround ? 32 : liquid ? 12 : 7) * dt;
    vel.x = approach(vel.x, this.moveX * sp, accel);
    vel.z = approach(vel.z, this.moveZ * sp, accel);

    if (this.climbing) {
      vel.y = approach(vel.y, 3.2, 40 * dt);
    } else if (liquid) {
      vel.y -= 6 * dt;
      vel.y *= Math.max(0, 1 - 4 * dt);
      if (this.wantSwim || this.submerged) vel.y = approach(vel.y, this.inLava ? 2 : 2.6, 22 * dt);
    } else {
      vel.y = Math.max(vel.y - GRAVITY * dt, -MAX_FALL);
    }

    const decay = Math.max(0, 1 - (wasOnGround ? 8 : 2) * dt);
    this.knockX *= decay;
    this.knockZ *= decay;

    this.onGround = false;
    const bx = this.moveAxis(0, (vel.x + this.knockX) * dt);
    const bz = this.moveAxis(2, (vel.z + this.knockZ) * dt);
    if (bx) { vel.x = 0; this.knockX = 0; }
    if (bz) { vel.z = 0; this.knockZ = 0; }
    this.blockedH = bx || bz;
    const by = this.moveAxis(1, vel.y * dt);
    if (by) vel.y = 0;

    if (this.blockedH && moving && !this.dead) {
      if (this.climbing) {
        // handled by climb flag
      } else if (wasOnGround && !liquid) {
        const l = 0.35;
        if (!v.collides(p.x + this.moveX * l, p.y + 1.05, p.z + this.moveZ * l, this.width, this.height)) vel.y = JUMP_V;
      } else if (liquid) {
        if (!v.collides(p.x + this.moveX * 0.4, p.y + 1.05, p.z + this.moveZ * 0.4, this.width, this.height)) vel.y = Math.max(vel.y, 6);
      }
    }
    this.hSpeed = Math.hypot(vel.x, vel.z);

    // Footstep sound events
    if (this.onGround && this.hSpeed > 0.6 && !this.dead) {
      this.stepDist += this.hSpeed * dt;
      if (this.stepDist > 1.1) {
        this.stepDist = 0;
        this.emitStep();
      }
    }
  }

  emitStep() {
    const p = this.position;
    const id = this.voxels.block(Math.floor(p.x), Math.floor(p.y - 0.2), Math.floor(p.z));
    this.game.events.emit('mobStep', { species: this.species, material: BLOCKS[id]?.sound ?? 'stone', pos: p, mob: this });
  }

  // Liquids, fire, sunlight, fall damage.
  environment(dt) {
    const p = this.position, v = this.voxels;
    const bx = Math.floor(p.x), bz = Math.floor(p.z);
    const feet = v.block(bx, Math.floor(p.y + 0.1), bz);
    const mid = v.block(bx, Math.floor(p.y + this.height * 0.5), bz);
    const head = v.block(bx, Math.floor(p.y + this.height * 0.9), bz);
    const wasWater = this.inWater;
    this.inWater = feet === WATER || mid === WATER;
    this.inLava = feet === LAVA || mid === LAVA;
    this.submerged = mid === WATER || mid === LAVA || head === WATER || head === LAVA;

    if (this.inWater && !wasWater && this.velocity.y < -3) {
      this.game.events.emit('splash', { pos: { x: p.x, y: p.y, z: p.z } });
    }
    if (this.inWater || this.inLava) {
      this.fallPeak = p.y;
      if (this.inWater) this.burning = 0;
    }
    // Fall damage
    if (this.onGround) {
      const fall = this.fallPeak - p.y;
      if (fall > 3 && !NO_FALL_DAMAGE.has(this.species) && !this.dead) this.harm(Math.floor(fall - 3), 'fall');
      this.fallPeak = p.y;
    } else if (p.y > this.fallPeak) this.fallPeak = p.y;

    if (this.dead) return;

    // Fire / lava blocks
    const fd = Math.max(BLOCKS[feet]?.fireDamage ?? 0, BLOCKS[mid]?.fireDamage ?? 0);
    if (fd > 0) {
      this.burn(this.inLava ? 8 : 5);
      this.fireBlockTimer = (this.fireBlockTimer ?? 0) + dt;
      if (this.fireBlockTimer >= 0.5) { this.fireBlockTimer = 0; this.harm(fd * 0.5, 'fire'); }
    }
    if (this.burning > 0) {
      this.burning -= dt;
      this.burnTick += dt;
      if (this.burnTick >= 1) { this.burnTick = 0; this.harm(1, 'burn'); }
    }

    // Sunlight
    this.envTimer -= dt;
    if (this.envTimer <= 0) {
      this.envTimer = 0.4;
      if (this.def.burnsInSun && !this.noBurn) {
        const day = this.game.env?.daylight ?? 0;
        if (day > 0.6 && !this.inWater) {
          this.exposed = v.skyExposed(bx, Math.floor(p.y + this.height), bz);
          if (this.exposed) this.burn(4);
        }
      }
    }
  }

  // --- per frame ------------------------------------------------------------

  update(dt) {
    if (this.removed) return;
    if (!this.voxels.loaded(this.position.x, this.position.z)) { this.syncTransform(); return; }
    this.age += dt;
    if (this.iframes > 0) this.iframes -= dt;
    if (this.hurtFlash > 0) this.hurtFlash -= dt;
    if (this.dead) {
      this.deathTimer += dt;
      if (this.deathTimer >= DEATH_TIME) { this.mobs.remove(this); return; }
    } else if (!this.noAI) {
      think(this, dt);
    }
    this.physics(dt);
    this.environment(dt);
    this.updateYaw(dt);
    this.syncModel(dt);
  }

  updateYaw(dt) {
    const d = angleDiff(this.yaw, this.targetYaw);
    const max = 9 * dt;
    this.yaw += Math.abs(d) < max ? d : Math.sign(d) * max;
  }

  syncTransform() {
    this.root.position.copy(this.position);
    this.root.rotation.y = this.yaw;
  }

  syncModel(dt) {
    this.syncTransform();
    const ai = this.ai, s = this.modelState;
    s.speed = this.hSpeed;
    s.hurt = this.hurtFlash > 0;
    s.dying = this.dead;
    s.attacking = ai.attackAnim > 0 || (!this.dead && ai.angry > 0 && this.kind !== 'passive');
    s.charge = ai.fuse > 0 ? Math.min(1, ai.fuse / 1.5) : 0;
    s.aim = ai.aim;
    if (ai.attackAnim > 0) ai.attackAnim -= dt;
    const m = this.model;
    m.setState?.(s);
    m.update?.(dt);
    if (m.lookAt) m.lookAt(this.headYaw, this.headPitch);
    if (this.dead && m.fallback) {
      this.root.rotation.z = Math.min(1, this.deathTimer / 0.5) * Math.PI / 2;
    }
    this.updateFlame();
  }

  updateFlame() {
    const on = this.burning > 0 && !this.dead;
    if (!on) { if (this.flame) this.flame.visible = false; return; }
    if (!this.flame) {
      const { geo, mat } = getFlameAssets();
      this.flame = new THREE.Group();
      for (let i = 0; i < 2; i++) {
        const m = new THREE.Mesh(geo, mat);
        m.rotation.y = i * Math.PI / 2;
        m.position.y = this.height * 0.5;
        m.scale.set(this.width * 1.4, this.height * 1.1, 1);
        this.flame.add(m);
      }
      this.root.add(this.flame);
    }
    this.flame.visible = true;
    const f = 1 + Math.sin(this.age * 30) * 0.08;
    this.flame.scale.set(f, 1 + Math.sin(this.age * 23) * 0.1, f);
  }

  dispose() {
    this.game.scene?.remove(this.root);
    this.model?.dispose?.();
    this.removed = true;
  }
}

export { angleDiff };
