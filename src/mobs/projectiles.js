import * as THREE from 'three';

const GRAVITY = 20;
const STUCK_LIFE = 6;
const MAX_LIFE = 8;
const _k = new THREE.Vector3();

let arrowAssets = null;
function getArrowAssets() {
  if (arrowAssets) return arrowAssets;
  const shaft = new THREE.BoxGeometry(0.05, 0.05, 0.7);
  const head = new THREE.BoxGeometry(0.09, 0.09, 0.12);
  head.translate(0, 0, 0.4);
  const fletch = new THREE.BoxGeometry(0.12, 0.02, 0.14);
  fletch.translate(0, 0, -0.3);
  arrowAssets = {
    shaft, head, fletch,
    shaftMat: new THREE.MeshBasicMaterial({ color: 0x8a6a3c }),
    headMat: new THREE.MeshBasicMaterial({ color: 0xb8b8b8 }),
    fletchMat: new THREE.MeshBasicMaterial({ color: 0xeeeeee }),
  };
  return arrowAssets;
}

class Arrow {
  constructor() {
    const a = getArrowAssets();
    this.object = new THREE.Group();
    this.object.add(new THREE.Mesh(a.shaft, a.shaftMat), new THREE.Mesh(a.head, a.headMat), new THREE.Mesh(a.fletch, a.fletchMat));
    this.pos = new THREE.Vector3();
    this.vel = new THREE.Vector3();
    this.life = 0;
    this.stuck = false;
    this.damage = 2;
    this.shooter = null;
    this.fromPlayer = false;
  }
}

export class Projectiles {
  constructor(game, mobs) {
    this.game = game;
    this.mobs = mobs;
    this.arrows = [];
    this.pool = [];
  }

  shoot(origin, dir, { speed = 24, damage = 2, shooter = null, fromPlayer = false } = {}) {
    const a = this.pool.pop() ?? new Arrow();
    a.pos.copy(origin);
    a.vel.copy(dir).normalize().multiplyScalar(speed);
    a.life = 0;
    a.stuck = false;
    a.damage = damage;
    a.shooter = shooter;
    a.fromPlayer = fromPlayer;
    a.object.position.copy(a.pos);
    this.orient(a);
    this.game.scene?.add(a.object);
    this.arrows.push(a);
    if (!shooter) this.game.events.emit('mobSound', { species: 'player', type: 'arrow', pos: origin });
    return a;
  }

  orient(a) {
    if (a.vel.lengthSq() > 1e-4) a.object.lookAt(a.pos.x + a.vel.x, a.pos.y + a.vel.y, a.pos.z + a.vel.z);
  }

  remove(i) {
    const a = this.arrows[i];
    this.game.scene?.remove(a.object);
    this.arrows.splice(i, 1);
    this.pool.push(a);
  }

  clear() {
    for (let i = this.arrows.length - 1; i >= 0; i--) this.remove(i);
  }

  update(dt) {
    const g = this.game, v = this.mobs.voxels, pl = g.player;
    for (let i = this.arrows.length - 1; i >= 0; i--) {
      const a = this.arrows[i];
      a.life += dt;
      if (a.life > (a.stuck ? STUCK_LIFE : MAX_LIFE)) { this.remove(i); continue; }
      if (a.stuck) continue;
      a.vel.y -= GRAVITY * dt;
      const len = a.vel.length() * dt;
      const steps = Math.max(1, Math.ceil(len / 0.35));
      const sx = a.vel.x * dt / steps, sy = a.vel.y * dt / steps, sz = a.vel.z * dt / steps;
      let done = false;
      for (let s = 0; s < steps && !done; s++) {
        a.pos.x += sx; a.pos.y += sy; a.pos.z += sz;
        if (v.solid(Math.floor(a.pos.x), Math.floor(a.pos.y), Math.floor(a.pos.z))) {
          a.stuck = true;
          a.life = 0;
          g.events.emit('mobSound', { species: 'arrow', type: 'hit', pos: a.pos });
          done = true;
          break;
        }
        if (!a.fromPlayer && pl?.position && (g.stats?.health ?? 1) > 0) {
          const p = pl.position;
          if (Math.abs(a.pos.x - p.x) < 0.45 && Math.abs(a.pos.z - p.z) < 0.45 && a.pos.y > p.y && a.pos.y < p.y + 1.85) {
            const r = g.stats?.damage?.(a.damage, a.shooter?.species ?? 'arrow');
            if (r !== false && r !== 0) {
              const l = Math.hypot(a.vel.x, a.vel.z) || 1;
              _k.set((a.vel.x / l) * 2.5, 2, (a.vel.z / l) * 2.5);
              pl.knockback?.(_k);
            }
            g.events.emit('attack', { attacker: a.shooter?.species ?? 'skeleton', target: 'player', damage: a.damage, pos: a.pos });
            g.events.emit('mobSound', { species: 'arrow', type: 'hit', pos: a.pos });
            this.remove(i);
            done = 'removed';
            break;
          }
        }
        if (a.fromPlayer) {
          const hit = this.mobs.mobAt(a.pos.x, a.pos.y, a.pos.z);
          if (hit) {
            hit.hurt(a.damage, a.vel, 'player');
            this.remove(i);
            done = 'removed';
            break;
          }
        }
      }
      if (done === 'removed') continue;
      a.object.position.copy(a.pos);
      if (!a.stuck) this.orient(a);
    }
  }
}
