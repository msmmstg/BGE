// Held items, break-crack overlay, block-break particles and the arrow mesh.
import * as THREE from 'three';
import { BLOCKS } from '../data/blocks.js';
import { resolveItem } from './itemMeshes.js';
import { Skin } from './skins.js';

const HAND_COLOR = '#c68e6c';

// ---------- first-person held item ----------
export function createHeld(models, itemId) {
  const group = new THREE.Group();
  group.name = 'heldItem';
  const hand = new THREE.Group();
  group.add(hand);
  const info = itemId == null || itemId === 0 ? null : resolveItem(itemId);
  const geo = info ? models.itemGeo.forHeld(itemId) : null;
  let mesh;
  const base = { x: 0.42, y: -0.32, z: -0.75 };
  if (geo && geo.kind === 'cube') {
    mesh = new THREE.Mesh(geo.geo, models.heldMat);
    mesh.rotation.set(0.15, -0.65, 0.05);
    base.x = 0.46; base.y = -0.3; base.z = -0.8;
  } else if (geo) {
    mesh = new THREE.Mesh(geo.geo, models.heldMat);
    const tool = /pickaxe|axe|shovel|hoe|sword|bow|fishing|shears|flint_and_steel/.test(geo.name ?? '');
    mesh.rotation.set(0.1, tool ? -0.5 : -0.4, tool ? -0.3 : -0.1);
    base.x = 0.5; base.y = tool ? -0.2 : -0.26; base.z = -0.85;
  } else {
    mesh = new THREE.Mesh(models.armGeo(), models.armMat);
    mesh.position.set(0, 0, -0.2);
    mesh.rotation.set(0.5, 0.35, 0);
    base.x = 0.42; base.y = -0.52; base.z = -0.55;
  }
  mesh.renderOrder = 1000;
  mesh.frustumCulled = false;
  let cleared = false;
  mesh.onBeforeRender = (renderer) => {
    // draw over the world so the item never clips into nearby walls
    if (!cleared) { renderer.clearDepth(); cleared = true; }
  };
  mesh.onAfterRender = () => { cleared = false; };
  hand.add(mesh);
  hand.position.set(base.x, base.y, base.z);

  let swingT = -1, last = performance.now() / 1000;
  const SWING = 0.32;
  const apply = () => {
    if (swingT < 0) { hand.rotation.set(0, 0, 0); hand.position.set(base.x, base.y, base.z); return; }
    const p = Math.min(1, swingT / SWING);
    const s = Math.sin(p * Math.PI), s2 = Math.sin(Math.sqrt(p) * Math.PI);
    hand.rotation.set(-s2 * 1.0, -s * 0.35, s * 0.25);
    hand.position.set(base.x - s2 * 0.18, base.y - s * 0.06 + s2 * 0.04, base.z - s2 * 0.12);
    if (p >= 1) swingT = -1;
  };
  const tick = (dt) => {
    if (swingT >= 0) { swingT += dt; apply(); }
  };
  group.userData.swing = () => { swingT = 0; apply(); };
  group.userData.update = tick;
  group.userData.itemId = itemId;
  // Self-driven: animates even if the owner never calls update().
  const umw = group.updateMatrixWorld.bind(group);
  group.updateMatrixWorld = (force) => {
    const now = performance.now() / 1000;
    tick(Math.min(0.1, now - last));
    last = now;
    umw(force);
  };
  return group;
}

// ---------- crack overlay ----------
export function createCrack(models) {
  const g = new THREE.BoxGeometry(1.005, 1.005, 1.005);
  const uv = g.attributes.uv;
  const orig = new Float32Array(uv.array);
  const mat = new THREE.MeshBasicMaterial({
    map: models.game.textures?.atlas ?? null, transparent: true, depthWrite: false, alphaTest: 0.02,
    polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
  });
  const mesh = new THREE.Mesh(g, mat);
  mesh.visible = false;
  mesh.renderOrder = 2;
  mesh.frustumCulled = false;
  let stage = -2;
  return {
    mesh,
    setStage(n) {
      n = Math.floor(n);
      if (!(n >= 0)) { mesh.visible = false; stage = -1; return; }
      n = Math.min(9, n);
      if (n === stage) { mesh.visible = true; return; }
      stage = n;
      const tx = models.game.textures;
      if (!tx?.uv) { mesh.visible = false; return; }
      if (mat.map !== tx.atlas) { mat.map = tx.atlas; mat.needsUpdate = true; }
      const r = tx.uv(`crack_${n}`);
      for (let i = 0; i < uv.count; i++) {
        uv.setXY(i, r.u0 + orig[i * 2] * (r.u1 - r.u0), r.v0 + (1 - orig[i * 2 + 1]) * (r.v1 - r.v0));
      }
      uv.needsUpdate = true;
      mesh.visible = true;
    },
    setBlock(x, y, z) { mesh.position.set(Math.floor(x) + 0.5, Math.floor(y) + 0.5, Math.floor(z) + 0.5); },
    dispose() { g.dispose(); mat.dispose(); },
  };
}

// ---------- block-break particles ----------
const PIECES = 6;
export function particleGeos(models, key) {
  let list = models._particleGeos.get(key);
  if (list) return list;
  list = [];
  const tx = models.game.textures;
  const r = tx.uv(key);
  const rnd = Math.random;
  for (let n = 0; n < PIECES; n++) {
    const g = new THREE.BoxGeometry(1, 1, 1);
    g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(24 * 3).fill(1), 3));
    const uv = g.attributes.uv;
    // a random 4x4-texel window of the tile on every face
    const tw = (r.u1 - r.u0) / 16, th = (r.v1 - r.v0) / 16;
    const ox = Math.floor(rnd() * 12), oy = Math.floor(rnd() * 12);
    for (let i = 0; i < uv.count; i++) {
      uv.setXY(i, r.u0 + (ox + uv.getX(i) * 4) * tw, r.v0 + (oy + (1 - uv.getY(i)) * 4) * th);
    }
    list.push(g);
  }
  models._particleGeos.set(key, list);
  return list;
}

export class ParticleBurst {
  constructor(models, key, pos, count, opts = {}) {
    this.models = models;
    this.object = new THREE.Group();
    this.object.position.set(0, 0, 0);
    const geos = particleGeos(models, key);
    this.items = [];
    const speed = opts.speed ?? 2.4, spread = opts.spread ?? 0.45;
    for (let i = 0; i < count; i++) {
      const mesh = new THREE.Mesh(geos[i % geos.length], models.dropMat);
      const s = 0.07 + Math.random() * 0.06;
      mesh.scale.setScalar(s);
      mesh.position.set(pos.x + (Math.random() - 0.5) * spread, pos.y + (Math.random() - 0.5) * spread, pos.z + (Math.random() - 0.5) * spread);
      this.items.push({
        mesh, s, life: 0.55 + Math.random() * 0.5, age: 0,
        vx: (Math.random() - 0.5) * speed, vy: Math.random() * speed * 0.9 + 0.6, vz: (Math.random() - 0.5) * speed,
      });
      this.object.add(mesh);
    }
    this.alive = true;
  }
  /** Advance; returns false once every piece has faded out (then remove `object` from the scene). */
  update(dt) {
    const world = this.models.game.world;
    let any = false;
    for (const p of this.items) {
      if (p.age >= p.life) { p.mesh.visible = false; continue; }
      any = true;
      p.age += dt;
      p.vy -= 14 * dt;
      const m = p.mesh.position;
      const nx = m.x + p.vx * dt, ny = m.y + p.vy * dt, nz = m.z + p.vz * dt;
      if (world?.isSolid?.(Math.floor(m.x), Math.floor(ny - p.s * 0.5), Math.floor(m.z))) {
        p.vy = 0; p.vx *= 0.6; p.vz *= 0.6;
      } else m.y = ny;
      if (!world?.isSolid?.(Math.floor(nx), Math.floor(m.y), Math.floor(m.z))) m.x = nx; else p.vx = 0;
      if (!world?.isSolid?.(Math.floor(m.x), Math.floor(m.y), Math.floor(nz))) m.z = nz; else p.vz = 0;
      p.mesh.rotation.x += dt * 4; p.mesh.rotation.y += dt * 3;
      const f = 1 - Math.max(0, (p.age / p.life - 0.6) / 0.4);
      p.mesh.scale.setScalar(p.s * f);
    }
    this.alive = any;
    return any;
  }
  dispose() { this.object.removeFromParent(); }
}

/** Atlas key a particle should sample for a block/item id. */
export function particleKey(id) {
  const info = resolveItem(id);
  if (!info) return null;
  if (info.kind === 'cube') return info.keys.side;
  return info.key;
}
export function blockParticleKey(blockId) {
  const b = BLOCKS[blockId];
  return b ? b.tex.side : null;
}

// ---------- arrow ----------
export function createArrowMesh(models) {
  if (!models._arrowGeo) {
    const parts = [];
    const box = (w, h, d, x, y, z, color, rot) => {
      const g = new THREE.BoxGeometry(w, h, d);
      if (rot) g.rotateZ(rot);
      g.translate(x, y, z);
      const n = g.attributes.position.count, col = new Float32Array(n * 3);
      const c = new THREE.Color(color);
      for (let i = 0; i < n; i++) { col[i * 3] = c.r; col[i * 3 + 1] = c.g; col[i * 3 + 2] = c.b; }
      g.setAttribute('color', new THREE.BufferAttribute(col, 3));
      g.deleteAttribute('uv');
      parts.push(g);
    };
    box(0.035, 0.035, 0.62, 0, 0, 0, 0x9a7444);
    box(0.07, 0.07, 0.07, 0, 0, 0.33, 0xb9b9b9);
    box(0.045, 0.045, 0.06, 0, 0, 0.385, 0xdadada);
    for (const rot of [0, Math.PI / 2]) {
      box(0.1, 0.012, 0.14, 0, 0, -0.27, 0xf2f2f2, rot);
      box(0.1, 0.012, 0.09, 0, 0, -0.2, 0xe4e4e4, rot);
    }
    models._arrowGeo = mergeBoxes(parts);
  }
  const m = new THREE.Mesh(models._arrowGeo, models.solidMat);
  m.name = 'arrow';
  return m;
}

function mergeBoxes(list) {
  let vCount = 0, iCount = 0;
  for (const g of list) { vCount += g.attributes.position.count; iCount += g.index.count; }
  const pos = new Float32Array(vCount * 3), col = new Float32Array(vCount * 3), idx = new Uint16Array(iCount);
  let vo = 0, io = 0;
  for (const g of list) {
    pos.set(g.attributes.position.array, vo * 3);
    col.set(g.attributes.color.array, vo * 3);
    for (let i = 0; i < g.index.count; i++) idx[io + i] = g.index.array[i] + vo;
    vo += g.attributes.position.count; io += g.index.count;
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  out.setAttribute('color', new THREE.BufferAttribute(col, 3));
  out.setIndex(new THREE.BufferAttribute(idx, 1));
  out.computeVertexNormals();
  return out;
}

export function makeArmAssets() {
  const sk = new Skin('arm', 'std');
  sk.base(HAND_COLOR, 0.05);
  sk.faces.pz.tint(0, 0, 8, 8, 1);
  return sk;
}
