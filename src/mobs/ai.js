import * as THREE from 'three';
import { BLOCKS } from '../data/blocks.js';
import { WATER, angleDiff } from './voxel.js';

export const BLOCKED = 0;
export const CLEAR = 1;
export const STEP = 2;
export const UNSAFE = -1;

const _o = new THREE.Vector3();
const _d = new THREE.Vector3();
const _k = new THREE.Vector3();
const T = { alive: false, x: 0, y: 0, z: 0, dx: 0, dz: 0, hd: 0, dy: 0, d3: 0, eyeY: 0 };
const rand = (a, b) => a + Math.random() * (b - a);

// Classify the cell `dist` metres ahead of the mob along unit (dx,dz).
export function probe(mob, dx, dz, dist = 0.9, maxDrop = 2, allowWater = false) {
  const v = mob.voxels, p = mob.position;
  const reach = mob.width / 2 + dist;
  const cx = Math.floor(p.x + dx * reach), cz = Math.floor(p.z + dz * reach);
  const fy = Math.floor(p.y + 0.01);
  const n = Math.max(1, Math.ceil(mob.height - 0.05));
  let result = CLEAR;
  if (v.solid(cx, fy, cz)) {
    for (let j = 1; j <= n; j++) if (v.solid(cx, fy + j, cz)) return BLOCKED;
    if (v.solid(Math.floor(p.x), fy + n, Math.floor(p.z))) return BLOCKED;
    result = STEP;
  } else {
    for (let j = 1; j < n; j++) if (v.solid(cx, fy + j, cz)) return BLOCKED;
  }
  const base = result === STEP ? fy + 1 : fy;
  for (let k = 0; k <= maxDrop + 1; k++) {
    const y = base - k;
    if (v.harmful(cx, y, cz)) return UNSAFE;
    if (v.liquid(cx, y, cz)) return allowWater && v.block(cx, y, cz) === WATER ? result : UNSAFE;
    if (v.solid(cx, y - 1, cz)) return result;
  }
  return UNSAFE;
}

function readTarget(mob) {
  const g = mob.game, pl = g.player;
  T.alive = false;
  if (!pl?.position || (g.stats && g.stats.health <= 0) || g.state?.inMenu === 'death') return T;
  const p = pl.position, m = mob.position;
  T.alive = true;
  T.x = p.x; T.y = p.y; T.z = p.z;
  T.dx = p.x - m.x; T.dz = p.z - m.z;
  T.hd = Math.hypot(T.dx, T.dz);
  T.dy = p.y - m.y;
  T.eyeY = p.y + (pl.eyeHeight ?? 1.62);
  T.d3 = Math.hypot(T.hd, T.dy);
  return T;
}

function hasLOS(mob, tx, ty, tz) {
  const w = mob.game.world;
  if (!w?.raycast) return true;
  _o.set(mob.position.x, mob.eyeY, mob.position.z);
  _d.set(tx - _o.x, ty - _o.y, tz - _o.z);
  const dist = _d.length();
  if (dist < 1) return true;
  _d.divideScalar(dist);
  const hit = w.raycast(_o, _d, dist);
  if (!hit) return true;
  return hit.dist >= dist - 0.6 || !BLOCKS[hit.id]?.solid;
}

function lookAt(mob, dt, tx, ty, tz, on = true) {
  let ty0 = 0, tp = 0;
  if (on) {
    const dx = tx - mob.position.x, dz = tz - mob.position.z;
    ty0 = Math.max(-1.1, Math.min(1.1, angleDiff(mob.yaw, Math.atan2(dx, dz))));
    tp = Math.max(-0.6, Math.min(0.6, Math.atan2(mob.eyeY - ty, Math.hypot(dx, dz))));
  }
  const k = Math.min(1, 8 * dt);
  mob.headYaw += (ty0 - mob.headYaw) * k;
  mob.headPitch += (tp - mob.headPitch) * k;
}

function idleSound(mob, dt, active, lo, hi) {
  const ai = mob.ai;
  ai.sound -= dt;
  if (ai.sound > 0) return;
  ai.sound = rand(lo, hi);
  if (active) mob.game.events.emit('mobSound', { species: mob.species, type: 'idle', mob, pos: mob.position });
}

// Steer toward unit dir (dx,dz) detouring around walls/cliffs. Returns rotated dir in `out`.
const out = { x: 0, z: 0 };
function steer(mob, dt, dx, dz, maxDrop, allowWater, dist = 0.9) {
  const ai = mob.ai;
  ai.detourTimer -= dt;
  ai.stuckTimer += dt;
  if (ai.stuckTimer >= 1) {
    const moved = Math.hypot(mob.position.x - ai.lastX, mob.position.z - ai.lastZ);
    ai.lastX = mob.position.x; ai.lastZ = mob.position.z;
    ai.stuckTimer = 0;
    if (moved < 0.25 && (mob.moveX !== 0 || mob.moveZ !== 0) && ai.detourTimer <= 0) {
      ai.detour = (Math.random() < 0.5 ? 1 : -1) * rand(1.0, 2.2);
      ai.detourTimer = 1.2;
    }
  }
  if (ai.detourTimer <= 0) {
    ai.detourTimer = 0.3;
    const angles = [0, 0.6, -0.6, 1.2, -1.2, 1.9, -1.9, 2.6];
    ai.detour = 0;
    let best = null;
    for (let i = 0; i < angles.length; i++) {
      const a = angles[i], c = Math.cos(a), s = Math.sin(a);
      const rx = dx * c - dz * s, rz = dx * s + dz * c;
      const r = probe(mob, rx, rz, dist, maxDrop, allowWater);
      if (r === CLEAR || r === STEP) { best = a; break; }
    }
    if (best !== null) ai.detour = best;
    else ai.detour = 0;
  }
  const c = Math.cos(ai.detour), s = Math.sin(ai.detour);
  out.x = dx * c - dz * s;
  out.z = dx * s + dz * c;
  return out;
}

function pickHeading(mob, maxDrop = 2) {
  const ai = mob.ai;
  for (let i = 0; i < 8; i++) {
    const a = Math.random() * Math.PI * 2;
    const hx = Math.sin(a), hz = Math.cos(a);
    const r = probe(mob, hx, hz, 1.2, maxDrop);
    if (r === CLEAR || r === STEP) { ai.hx = hx; ai.hz = hz; return true; }
  }
  return false;
}

function wander(mob, dt, speedMul, maxDrop = 2) {
  const ai = mob.ai;
  ai.timer -= dt;
  if (ai.state !== 'wander') {
    mob.stop();
    mob.climbing = false;
    if (ai.timer <= 0) {
      if (pickHeading(mob, maxDrop)) {
        ai.state = 'wander';
        ai.timer = rand(2, 5);
      } else ai.timer = 1;
    }
    return;
  }
  if (ai.thinkTimer <= 0) {
    const r = probe(mob, ai.hx, ai.hz, 0.9, maxDrop);
    if (r !== CLEAR && r !== STEP && !pickHeading(mob, maxDrop)) ai.timer = 0;
  }
  mob.setMove(ai.hx, ai.hz, speedMul);
  if (ai.timer <= 0) { ai.state = 'idle'; ai.timer = rand(2, 6); mob.stop(); }
}

function passiveAI(mob, dt) {
  const ai = mob.ai;
  if (ai.fleeTimer > 0) {
    ai.fleeTimer -= dt;
    let dx = mob.position.x - mob.threatX, dz = mob.position.z - mob.threatZ;
    const l = Math.hypot(dx, dz) || 1;
    dx /= l; dz /= l;
    const s = steer(mob, dt, dx, dz, 3, false, 1.0);
    mob.setMove(s.x, s.z, 1.9);
    if (ai.fleeTimer <= 0) { ai.state = 'idle'; ai.timer = 1; mob.stop(); }
    return;
  }
  if (mob.inWater) {
    // swim toward nearest shore: keep heading, push up
    mob.wantSwim = true;
    if (!ai.hx && !ai.hz) pickHeading(mob, 3);
    mob.setMove(ai.hx, ai.hz, 0.8);
    return;
  }
  mob.wantSwim = false;
  wander(mob, dt, 1);
  const t = readTarget(mob);
  const look = t.alive && t.hd < 8 && ai.state === 'idle';
  lookAt(mob, dt, t.x, t.eyeY, t.z, look);
  idleSound(mob, dt, t.alive && t.hd < 24, 6, 16);
}

function hitPlayer(mob, dmg, kb = 5) {
  const g = mob.game;
  const r = g.stats?.damage?.(dmg, mob.species);
  const dx = T.dx, dz = T.dz, l = Math.hypot(dx, dz) || 1;
  if (r !== false && r !== 0) {
    _k.set((dx / l) * kb, 3.2, (dz / l) * kb);
    g.player?.knockback?.(_k);
  }
  g.events.emit('attack', { attacker: mob.species, target: 'player', damage: dmg, mob, pos: mob.position });
}

function inReach(mob, reach) {
  if (T.hd - (mob.width / 2 + 0.3) > reach) return false;
  return T.y < mob.position.y + mob.height && T.y + 1.8 > mob.position.y - 0.2;
}

function tryMelee(mob, dmg, cd = 1.0, reach = 0.9, kb = 5) {
  const ai = mob.ai;
  if (ai.attackCd > 0 || !inReach(mob, reach)) return false;
  ai.attackCd = cd;
  ai.attackAnim = 0.35;
  hitPlayer(mob, dmg, kb);
  return true;
}

// Acquire / keep a target. Returns true while chasing.
function aggro(mob, dt, detect, daylightPassive = false) {
  const ai = mob.ai;
  ai.losTimer -= dt;
  if (T.alive && ai.losTimer <= 0) {
    ai.losTimer = 0.25;
    ai.los = T.d3 < detect * 1.5 ? hasLOS(mob, T.x, T.eyeY, T.z) : false;
  }
  if (!T.alive) { ai.angry = 0; return false; }
  const calm = daylightPassive && (mob.game.env?.daylight ?? 0) > 0.5;
  if (!calm && T.d3 < detect && (ai.los || T.d3 < 3.5) && ai.angry < 8) ai.angry = 8;
  if (ai.angry > 0 && T.d3 > detect * 2.2) ai.angry = 0;
  return ai.angry > 0;
}

function chase(mob, dt, mul, stopDist = 0) {
  if (T.hd <= stopDist) { mob.stop(); mob.faceToward(T.x, T.z); return; }
  const dx = T.dx / (T.hd || 1), dz = T.dz / (T.hd || 1);
  const s = steer(mob, dt, dx, dz, 3, true);
  mob.setMove(s.x, s.z, mul);
  mob.targetYaw = Math.atan2(dx, dz);
  mob.wantSwim = mob.inWater;
}

function meleeAI(mob, dt) {
  const ai = mob.ai, def = mob.def;
  const t = readTarget(mob);
  const detect = mob.species === 'spider' ? 16 : 22;
  const chasing = aggro(mob, dt, detect, mob.species === 'spider' && def.neutralInDaylight);
  ai.attackCd -= dt;
  if (chasing) {
    chase(mob, dt, 1.25, 0.6);
    lookAt(mob, dt, t.x, t.eyeY, t.z);
    if (mob.species === 'spider') spiderMoves(mob, dt);
    tryMelee(mob, def.damage, 1.0, mob.species === 'spider' ? 1.0 : 0.8);
    idleSound(mob, dt, true, 3, 8);
  } else {
    mob.climbing = false;
    wander(mob, dt, 0.7, 3);
    lookAt(mob, dt, 0, 0, 0, false);
    idleSound(mob, dt, t.alive && t.hd < 16, 6, 16);
  }
}

function spiderMoves(mob, dt) {
  const ai = mob.ai;
  ai.lungeCd -= dt;
  if (mob.blockedH && T.dy > -0.5) ai.climbT = 0.25;
  ai.climbT = (ai.climbT ?? 0) - dt;
  mob.climbing = ai.climbT > 0;
  if (ai.lungeCd <= 0 && mob.onGround && ai.los && T.hd > 2.2 && T.hd < 5 && Math.abs(T.dy) < 2) {
    ai.lungeCd = rand(2, 4);
    const l = T.hd || 1;
    mob.velocity.set((T.dx / l) * 6.5, 6, (T.dz / l) * 6.5);
    mob.onGround = false;
  }
}

function wolfAI(mob, dt) {
  const ai = mob.ai;
  const t = readTarget(mob);
  ai.attackCd -= dt;
  if (!t.alive) ai.angry = 0;
  if (ai.angry > 0 && t.d3 < 40) {
    chase(mob, dt, 1.3, 0.6);
    lookAt(mob, dt, t.x, t.eyeY, t.z);
    tryMelee(mob, mob.def.damage, 1.0, 0.9);
    idleSound(mob, dt, true, 2.5, 5);
    if (!mob.inWater) mob.wantSwim = false;
  } else {
    ai.angry = 0;
    wander(mob, dt, 0.9);
    lookAt(mob, dt, t.x, t.eyeY, t.z, t.alive && t.hd < 8);
  }
}

function endermanAI(mob, dt) {
  const ai = mob.ai, g = mob.game;
  const t = readTarget(mob);
  ai.attackCd -= dt;
  ai.teleportCd -= dt;
  if (mob.inWater) { mob.wantSwim = true; if (ai.teleportCd < 3) { mob.teleport(14); ai.teleportCd = 1.5; } }
  if (t.alive && ai.angry <= 0) {
    // stare detection (throttled with LOS)
    ai.losTimer -= dt;
    if (ai.losTimer <= 0) {
      ai.losTimer = 0.2;
      const cam = g.camera;
      if (cam && t.d3 < 48) {
        cam.getWorldDirection(_d);
        _o.set(mob.position.x - cam.position.x, mob.eyeY - cam.position.y, mob.position.z - cam.position.z);
        const len = _o.length();
        if (len > 0.1) {
          const dot = _o.dot(_d) / len;
          if (dot > 1 - 0.05 / len && hasLOS(mob, t.x, t.eyeY, t.z)) {
            ai.angry = 60;
            g.events.emit('mobSound', { species: mob.species, type: 'angry', mob, pos: mob.position });
          }
        }
      }
    }
  }
  if (ai.angry > 0 && t.alive) {
    chase(mob, dt, 1.4, 0.7);
    lookAt(mob, dt, t.x, t.eyeY, t.z);
    tryMelee(mob, mob.def.damage, 1.2, 1.0, 6);
    if (ai.teleportCd <= 0) {
      ai.teleportCd = rand(3, 7);
      if (t.hd > 14) mob.teleportTo(t.x + rand(-4, 4), t.z + rand(-4, 4), t.y + 6);
      else if (Math.random() < 0.3) mob.teleport(7);
    }
    idleSound(mob, dt, true, 3, 6);
  } else {
    ai.angry = 0;
    wander(mob, dt, 0.8, 3);
    lookAt(mob, dt, 0, 0, 0, false);
    if (ai.teleportCd <= 0) { ai.teleportCd = rand(25, 60); mob.teleport(8); }
    idleSound(mob, dt, t.alive && t.hd < 20, 14, 30);
  }
}

function skeletonAI(mob, dt) {
  const ai = mob.ai;
  const t = readTarget(mob);
  const chasing = aggro(mob, dt, 22);
  ai.shootCd -= dt;
  if (!chasing) {
    ai.aim = 0;
    wander(mob, dt, 0.7, 3);
    lookAt(mob, dt, 0, 0, 0, false);
    idleSound(mob, dt, t.alive && t.hd < 16, 6, 16);
    return;
  }
  lookAt(mob, dt, t.x, t.eyeY, t.z);
  mob.faceToward(t.x, t.z);
  const nx = T.dx / (T.hd || 1), nz = T.dz / (T.hd || 1);
  if (ai.los && T.hd < 18) {
    ai.strafeTimer -= dt;
    if (ai.strafeTimer <= 0) { ai.strafeTimer = rand(1.5, 3.5); ai.strafe = Math.random() < 0.5 ? 1 : -1; }
    let fx = 0, fz = 0;
    if (T.hd > 11) { fx = nx; fz = nz; }
    else if (T.hd < 6) { fx = -nx; fz = -nz; }
    const sx = -nz * ai.strafe * 0.7, sz = nx * ai.strafe * 0.7;
    const s = steer(mob, dt, fx + sx, fz + sz, 2, false, 1.0);
    mob.setMove(s.x, s.z, 0.8);
    mob.targetYaw = Math.atan2(nx, nz);
    // shooting
    if (ai.shootCd <= 0) {
      ai.aim = Math.min(1, ai.aim + dt / 0.7);
      if (ai.aim >= 1) {
        fireArrow(mob, t);
        ai.aim = 0;
        ai.shootCd = rand(1.4, 2.4);
      }
    } else ai.aim = Math.max(0, ai.aim - dt * 2);
  } else {
    ai.aim = 0;
    chase(mob, dt, 1.0, 5);
  }
  idleSound(mob, dt, true, 4, 9);
}

function fireArrow(mob, t) {
  const speed = 24;
  const ox = mob.position.x, oy = mob.eyeY, oz = mob.position.z;
  const dist = Math.hypot(t.x - ox, t.eyeY - 0.3 - oy, t.z - oz);
  const flight = dist / speed;
  const ay = t.eyeY - 0.35 + 0.5 * 20 * flight * flight * 0.9;
  const spread = 0.04 * dist;
  _d.set(t.x - ox + rand(-spread, spread) * 0.5, ay - oy + rand(-spread, spread) * 0.3, t.z - oz + rand(-spread, spread) * 0.5).normalize();
  mob.mobs.shootArrow(_o.set(ox + _d.x * 0.5, oy - 0.1, oz + _d.z * 0.5), _d, {
    speed, damage: mob.def.damage + Math.floor(Math.random() * 3), shooter: mob,
  });
  mob.game.events.emit('mobSound', { species: mob.species, type: 'shoot', mob, pos: mob.position });
}

function creeperAI(mob, dt) {
  const ai = mob.ai;
  const t = readTarget(mob);
  const chasing = aggro(mob, dt, 18);
  if (!chasing || !t.alive) {
    if (ai.fuse > 0) ai.fuse = Math.max(0, ai.fuse - dt * 2);
    ai.fusing = false;
    wander(mob, dt, 0.7, 3);
    lookAt(mob, dt, 0, 0, 0, false);
    idleSound(mob, dt, false, 10, 20);
    return;
  }
  lookAt(mob, dt, t.x, t.eyeY, t.z);
  if (!ai.fusing && T.hd < 2.8 && Math.abs(T.dy) < 2.2 && ai.los) {
    ai.fusing = true;
    mob.game.events.emit('mobSound', { species: mob.species, type: 'fuse', mob, pos: mob.position });
  }
  if (ai.fusing) {
    if (T.hd > 7.5) ai.fusing = false;
    else {
      ai.fuse += dt;
      mob.stop();
      mob.faceToward(t.x, t.z);
      if (ai.fuse >= 1.5) {
        const p = mob.position;
        const cx = p.x, cy = p.y + mob.height * 0.5, cz = p.z;
        mob.mobs.remove(mob);
        mob.mobs.explode(cx, cy, cz, 3, { source: 'creeper' });
      }
      return;
    }
  }
  if (ai.fuse > 0) ai.fuse = Math.max(0, ai.fuse - dt * 1.5);
  chase(mob, dt, 1.2, 1.0);
}

export function think(mob, dt) {
  const ai = mob.ai;
  ai.thinkTimer -= dt;
  if (ai.angry > 0) ai.angry -= dt;
  switch (mob.species) {
    case 'zombie': case 'spider': meleeAI(mob, dt); break;
    case 'skeleton': skeletonAI(mob, dt); break;
    case 'creeper': creeperAI(mob, dt); break;
    case 'wolf': wolfAI(mob, dt); break;
    case 'enderman': endermanAI(mob, dt); break;
    default: passiveAI(mob, dt);
  }
  if (ai.thinkTimer <= 0) ai.thinkTimer = 0.25;
}
