import * as THREE from 'three';
import { BLOCKS, BLOCK } from '../data/blocks.js';
import { ITEMS, ITEM } from '../data/items.js';
import { SOLID, LIQUID, REPLACEABLE, PLANT } from '../world/blocktables.js';

const HALF_W = 0.3, HEIGHT = 1.8, REACH = 5;
const GRAVITY = 32, TERMINAL = 78, JUMP_V = 8.6;
const WALK = 4.3, SPRINT = 5.9, SNEAK = 1.5, FLY = 11, FLY_SPRINT = 22;
const EPS = 1e-4;
const DEG = Math.PI / 180;

const _o = new THREE.Vector3(), _d = new THREE.Vector3(), _v = new THREE.Vector3(), _mn = new THREE.Vector3(), _mx = new THREE.Vector3();

export class Player {
  constructor(game) {
    this.game = game;
    this.position = new THREE.Vector3(0.5, 80, 0.5); // feet
    this.velocity = new THREE.Vector3();
    this.yaw = 0; this.pitch = 0;
    this.eyeHeight = 1.62;
    this.width = HALF_W * 2; this.height = HEIGHT;
    this.onGround = false; this.inWater = false; this.headInWater = false; this.inLava = false;
    this.sprinting = false; this.sneaking = false; this.flying = false;
    this.burning = 0;
    this.sensitivity = 0.0024;
    this.keys = new Set();
    this.mouse = { left: false, right: false };
    this.fallPeak = 0;
    this.stepDist = 0;
    this.bob = 0;
    this.attackCd = 0; this.useCd = 0; this.eatTimer = 0; this.eatingId = 0;
    this.mining = null; // { x,y,z,id,progress,time }
    this.target = null; // current block hit
    this.projectiles = [];
    this.particles = [];
    this.hurtTilt = 0;
    this._fireTick = 0; this._cactusTick = 0;
    this._jumpCd = 0;
    this._lastW = -10;
    this._heldId = -1; this.held = null;
    this._fov = 75;
    this._pendingSpawn = true;
    this._dbl = 0;

    const params = game.params;
    if (params?.has('fly')) this.flying = true;

    this._bind();
  }

  // ---- setup -------------------------------------------------------------------------
  init() {
    const g = this.game;
    const sp = g.world?.spawnPoint;
    if (sp) this.teleport(sp.x, sp.y, sp.z);
    if (g.models?.createCrackMesh) {
      try {
        this.crack = g.models.createCrackMesh();
        const m = this.crack.mesh || this.crack;
        m.visible = false;
        g.scene.add(m);
      } catch (e) { this.crack = null; }
    }
    // block outline
    const edges = new THREE.EdgesGeometry(new THREE.BoxGeometry(1.004, 1.004, 1.004));
    this.outline = new THREE.LineSegments(edges, new THREE.LineBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.6 }));
    this.outline.visible = false;
    g.scene.add(this.outline);
    g.events.on('playerRespawn', () => { if (!this._respawning) this._toSpawn(); });
    g.events.on('playerHurt', () => { this.hurtTilt = 1; });
    this._updateCamera();
  }

  _bind() {
    const g = this.game;
    const canvas = g.canvas || g.dom?.canvas;
    this._onKeyDown = (e) => this._keyDown(e);
    this._onKeyUp = (e) => { this.keys.delete(e.code); };
    window.addEventListener('keydown', this._onKeyDown);
    window.addEventListener('keyup', this._onKeyUp);
    window.addEventListener('blur', () => { this.keys.clear(); this.mouse.left = this.mouse.right = false; });
    document.addEventListener('mousemove', (e) => {
      if (!g.state.running || g.state.inMenu) return;
      this.yaw -= e.movementX * this.sensitivity;
      this.pitch -= e.movementY * this.sensitivity;
      this.pitch = Math.max(-89 * DEG, Math.min(89 * DEG, this.pitch));
    });
    document.addEventListener('mousedown', (e) => {
      if (!g.state.running || g.state.inMenu) return;
      if (e.button === 0) { this.mouse.left = true; this._attackPressed = true; }
      else if (e.button === 2) { this.mouse.right = true; this._usePressed = true; }
      else if (e.button === 1) { e.preventDefault(); this.pickBlock(); }
    });
    document.addEventListener('mouseup', (e) => {
      if (e.button === 0) this.mouse.left = false;
      else if (e.button === 2) { this.mouse.right = false; this.eatTimer = 0; }
    });
    document.addEventListener('contextmenu', (e) => { if (e.target === canvas) e.preventDefault(); });
    document.addEventListener('wheel', (e) => {
      if (!g.state.running || g.state.inMenu) return;
      g.inventory?.cycleSelected?.(e.deltaY > 0 ? 1 : -1);
    }, { passive: true });
    canvas?.addEventListener('click', () => {
      const s = g.state;
      if (document.pointerLockElement === canvas || s.inMenu) return;
      try { const r = canvas.requestPointerLock?.(); r?.catch?.(() => {}); } catch (err) { /* headless */ }
    });
    document.addEventListener('pointerlockchange', () => {
      const s = g.state;
      const locked = document.pointerLockElement === canvas;
      if (locked) { if (!s.inMenu) s.running = true; }
      else s.running = false;
    });
  }

  _keyDown(e) {
    const g = this.game, s = g.state;
    if (e.target && (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA')) return;
    if (!this.keys.has(e.code)) {
      if (e.code === 'KeyW' && s.running) {
        const now = performance.now();
        if (now - this._lastW < 300) this._sprintToggle = true;
        this._lastW = now;
      }
    }
    this.keys.add(e.code);
    if (!s.running || s.inMenu) return;
    if (e.code === 'KeyE') { g.ui?.toggleInventory?.(); e.preventDefault(); }
    else if (e.code === 'KeyQ') { this.dropItem(e.shiftKey || e.ctrlKey); e.preventDefault(); }
    else if (e.code === 'KeyF') this.flying = !this.flying;
    else if (e.code.startsWith('Digit')) {
      const n = Number(e.code.slice(5));
      g.inventory?.setSelected?.(n === 0 ? 9 : n - 1);
    } else if (e.code === 'Space' && this.flying) {
      const now = performance.now();
      if (now - this._lastSpace < 250 && false) this.flying = false;
      this._lastSpace = now;
    }
  }

  dispose() {
    window.removeEventListener('keydown', this._onKeyDown);
    window.removeEventListener('keyup', this._onKeyUp);
  }

  // ---- public API --------------------------------------------------------------------------
  get eyeY() { return this.position.y + this.eyeHeight; }

  teleport(x, y, z) {
    this.position.set(x, y, z);
    this.velocity.set(0, 0, 0);
    this.fallPeak = y;
    this._updateCamera();
  }

  _toSpawn() {
    const w = this.game.world;
    const sp = w?.spawnPoint || { x: 0.5, y: 80, z: 0.5 };
    if (w && !w.isLoaded(sp.x, sp.z)) w.loadAround(sp.x, sp.z, 2);
    const s = w ? w.findSafeSpawn(sp.x, sp.z) : sp;
    this.teleport(s.x, s.y + 0.05, s.z);
    this.burning = 0;
  }

  respawn() {
    const st = this.game.stats;
    if (st?.dead) { this._respawning = true; st.respawn(); this._respawning = false; }
    this._toSpawn();
  }

  knockback(v) {
    this.velocity.x += v.x; this.velocity.y += v.y; this.velocity.z += v.z;
    this.onGround = false;
  }

  setLook(yaw, pitch) { this.yaw = yaw; this.pitch = Math.max(-89 * DEG, Math.min(89 * DEG, pitch)); this._updateCamera(); }
  lookAt(x, y, z) {
    const dx = x - this.position.x, dy = y - this.eyeY, dz = z - this.position.z;
    this.yaw = Math.atan2(-dx, -dz);
    this.pitch = Math.atan2(dy, Math.hypot(dx, dz));
    this._updateCamera();
  }
  getEye(out = _o) { return out.set(this.position.x, this.eyeY, this.position.z); }
  getDir(out = _d) {
    const cp = Math.cos(this.pitch);
    return out.set(-Math.sin(this.yaw) * cp, Math.sin(this.pitch), -Math.cos(this.yaw) * cp);
  }
  setFly(b) { this.flying = !!b; }

  // ---- update -------------------------------------------------------------------------------------
  update(dt) {
    const g = this.game, w = g.world;
    if (!w) return;
    if (this.attackCd > 0) this.attackCd -= dt;
    if (this.useCd > 0) this.useCd -= dt;
    if (this._jumpCd > 0) this._jumpCd -= dt;
    if (this._breakCd > 0) this._breakCd -= dt;
    const dead = g.stats?.dead;
    const active = g.state.running && !g.state.inMenu && !dead;

    if (w.isLoaded(this.position.x, this.position.z)) {
      const maxH = 1 / 60;
      const speed = Math.max(Math.abs(this.velocity.x), Math.abs(this.velocity.y), Math.abs(this.velocity.z), 1);
      const h = Math.min(maxH, 0.35 / speed);
      let left = Math.min(dt, 0.1);
      while (left > 1e-6) { const step = Math.min(h, left); this._physics(step, active); left -= step; }
    } else {
      this.velocity.set(0, 0, 0);
    }

    this._environment(dt);
    if (active) this._interact(dt);
    else { this._stopMining(); this.eatTimer = 0; }
    this._updateProjectiles(dt);
    this._updateParticles(dt);
    this._updateHeld(dt);
    this._updateCamera(dt);
  }

  _input() {
    const k = this.keys;
    let f = 0, s = 0;
    if (k.has('KeyW') || k.has('ArrowUp')) f += 1;
    if (k.has('KeyS') || k.has('ArrowDown')) f -= 1;
    if (k.has('KeyD') || k.has('ArrowRight')) s += 1;
    if (k.has('KeyA') || k.has('ArrowLeft')) s -= 1;
    return { f, s, jump: k.has('Space'), sneak: k.has('ShiftLeft') || k.has('ShiftRight'), sprint: k.has('ControlLeft') || k.has('ControlRight') };
  }

  _physics(h, active) {
    const w = this.game.world, stats = this.game.stats;
    const inp = active ? this._input() : { f: 0, s: 0, jump: false, sneak: false, sprint: false };
    const pos = this.position, vel = this.velocity;

    const fx = pos.x, fz = pos.z;
    this.inWater = w.getBlock(fx, pos.y + 0.4, fz) === BLOCK.water || w.getBlock(fx, pos.y + 1.2, fz) === BLOCK.water;
    this.inLava = w.getBlock(fx, pos.y + 0.4, fz) === BLOCK.lava;
    const inFluid = this.inWater || this.inLava;

    this.sneaking = inp.sneak && !this.flying;
    this.eyeHeight = this.sneaking ? 1.54 : 1.62;
    // sprint: Ctrl, or double-tap W
    const moving = inp.f > 0;
    if (!moving) this._sprintToggle = false;
    const canSprint = stats?.canSprint ? stats.canSprint() : true;
    this.sprinting = moving && !this.sneaking && canSprint && (inp.sprint || this._sprintToggle) && !(this.inWater && false);
    if (!this.sprinting && !inp.sprint) { /* keep toggle until W released */ }

    let speed = this.flying ? (this.sprinting ? FLY_SPRINT : FLY) : this.sneaking ? SNEAK : this.sprinting ? SPRINT : WALK;
    if (inFluid && !this.flying) speed *= this.inLava ? 0.35 : 0.6;

    // wish direction
    const sin = Math.sin(this.yaw), cos = Math.cos(this.yaw);
    let wx = -sin * inp.f + cos * inp.s, wz = -cos * inp.f - sin * inp.s;
    const wl = Math.hypot(wx, wz);
    if (wl > 1) { wx /= wl; wz /= wl; }
    const tx = wx * speed, tz = wz * speed;

    if (this.flying) {
      const a = Math.min(1, 8 * h);
      vel.x += (tx - vel.x) * a; vel.z += (tz - vel.z) * a;
      const ty = (inp.jump ? 1 : 0) - (inp.sneak ? 1 : 0);
      vel.y += (ty * (this.sprinting ? 14 : 8) - vel.y) * Math.min(1, 8 * h);
      this.onGround = false;
    } else {
      const grip = this.onGround ? 16 : inFluid ? 5 : 2.6;
      const a = Math.min(1, grip * h);
      vel.x += (tx - vel.x) * a; vel.z += (tz - vel.z) * a;
      if (inFluid) {
        const drag = this.inLava ? 4 : 2.2;
        const target = inp.jump ? (this.inLava ? 2.4 : 3.6) : (this.inLava ? -1.2 : -2.2);
        vel.y += (target - vel.y) * Math.min(1, drag * h);
        // climb out when pushing against a ledge
        if (inp.jump && !this.headInWater && this._blockedAhead(wx, wz)) vel.y = Math.max(vel.y, 6.2);
      } else {
        vel.y -= GRAVITY * h;
        if (vel.y < -TERMINAL) vel.y = -TERMINAL;
        if (inp.jump && this.onGround && this._jumpCd <= 0) {
          vel.y = JUMP_V; this.onGround = false; this._jumpCd = 0.1;
          if (this.sprinting) { vel.x += -sin * 1.8; vel.z += -cos * 1.8; }
          this._footstep(true);
        }
      }
    }

    // integrate with per-axis collision
    const wasGround = this.onGround;
    this._moveAxis(0, vel.x * h);
    this._moveAxis(2, vel.z * h);
    if (this.sneaking && wasGround && !this._groundBelow()) {
      // do not walk off edges while sneaking: undo horizontal motion
      this._moveAxis(0, -vel.x * h); this._moveAxis(2, -vel.z * h);
      vel.x = 0; vel.z = 0;
    }
    this.onGround = false;
    this._moveAxis(1, vel.y * h);

    // fall tracking
    if (this.onGround || inFluid || this.flying) {
      if (this.onGround && this._wasFalling && !inFluid && !this.flying) {
        const dist = this.fallPeak - pos.y;
        if (dist > 3) stats?.damage?.(Math.ceil(dist - 3), 'fall');
        if (dist > 1) this._footstep(true);
      }
      this.fallPeak = pos.y;
      this._wasFalling = false;
    } else {
      if (pos.y > this.fallPeak) this.fallPeak = pos.y;
      if (vel.y < 0) this._wasFalling = true;
    }

    // footsteps / bobbing
    const hs = Math.hypot(vel.x, vel.z);
    if (this.onGround && !this.flying && hs > 0.5) {
      this.stepDist += hs * h;
      this.bob += hs * h * 2.2;
      const stride = this.sprinting ? 1.35 : this.sneaking ? 2.6 : 1.7;
      if (this.stepDist >= stride) { this.stepDist = 0; this._footstep(false); }
    }
  }

  _blockedAhead(wx, wz) {
    if (!wx && !wz) return false;
    const w = this.game.world, p = this.position;
    const l = Math.hypot(wx, wz);
    const x = p.x + (wx / l) * 0.5, z = p.z + (wz / l) * 0.5;
    return SOLID[w.getBlock(x, p.y + 0.5, z)] === 1 && !SOLID[w.getBlock(x, p.y + 1.5, z)] && !SOLID[w.getBlock(x, p.y + 2.5, z)];
  }

  _groundBelow() {
    const w = this.game.world, p = this.position;
    const y = p.y - 0.15;
    for (const dx of [-HALF_W + 0.02, HALF_W - 0.02]) for (const dz of [-HALF_W + 0.02, HALF_W - 0.02]) {
      if (SOLID[w.getBlock(p.x + dx, y, p.z + dz)]) return true;
    }
    return false;
  }

  _collides(x, y, z) {
    _mn.set(x - HALF_W, y, z - HALF_W); _mx.set(x + HALF_W, y + HEIGHT, z + HALF_W);
    return this.game.world.collideAABB(_mn, _mx);
  }

  _moveAxis(axis, d) {
    if (d === 0) return;
    const p = this.position;
    let x = p.x, y = p.y, z = p.z;
    if (axis === 0) x += d; else if (axis === 1) y += d; else z += d;
    if (!this._collides(x, y, z)) { p.set(x, y, z); return; }
    if (axis === 0) {
      p.x = d > 0 ? Math.floor(x + HALF_W) - HALF_W - EPS : Math.floor(x - HALF_W) + 1 + HALF_W + EPS;
      this.velocity.x = 0;
    } else if (axis === 2) {
      p.z = d > 0 ? Math.floor(z + HALF_W) - HALF_W - EPS : Math.floor(z - HALF_W) + 1 + HALF_W + EPS;
      this.velocity.z = 0;
    } else {
      if (d > 0) p.y = Math.floor(y + HEIGHT) - HEIGHT - EPS;
      else { p.y = Math.floor(y) + 1; this.onGround = true; }
      this.velocity.y = 0;
    }
    if (this._collides(p.x, p.y, p.z)) {
      // stuck (e.g. block placed on us): push up
      p.y += 0.05;
    }
  }

  _footstep(jump) {
    const g = this.game, w = g.world, p = this.position;
    let mat = 'stone';
    if (this.inWater) mat = 'water';
    else {
      const below = w.getBlock(p.x, p.y - 0.2, p.z);
      const b = BLOCKS[below] || BLOCKS[w.getBlock(p.x, p.y + 0.1, p.z)];
      if (b && b.id !== 0) mat = b.sound;
    }
    g.events.emit('footstep', { material: mat, pos: { x: p.x, y: p.y, z: p.z }, sprint: this.sprinting, jump: !!jump });
  }

  // ---- environment: fire, lava, cactus, camera fluid ----------------------------------------------------------
  _environment(dt) {
    const g = this.game, w = g.world, p = this.position, stats = g.stats;
    const eyeBlock = w.getBlock(p.x, this.eyeY, p.z);
    this.headInWater = eyeBlock === BLOCK.water;
    const headLava = eyeBlock === BLOCK.lava;
    g.env?.setUnderwater?.(this.headInWater || headLava, headLava);
    _mn.set(p.x - HALF_W + 0.05, p.y + 0.05, p.z - HALF_W + 0.05); _mx.set(p.x + HALF_W - 0.05, p.y + HEIGHT - 0.05, p.z + HALF_W - 0.05);
    const dmg = w.fireDamageAt(_mn, _mx);
    this._fireTick -= dt;
    if (dmg > 0 && !this.inWater) {
      this.burning = Math.max(this.burning, 5);
      if (this._fireTick <= 0) { this._fireTick = 0.5; stats?.damage?.(Math.max(1, dmg * 0.5), this.inLava ? 'lava' : 'fire'); }
    } else if (this.burning > 0) {
      if (this.inWater) this.burning = 0;
      else {
        this.burning -= dt;
        if (this._fireTick <= 0) { this._fireTick = 1; stats?.damage?.(1, 'fire'); }
      }
    }
    // cactus
    this._cactusTick -= dt;
    if (this._cactusTick <= 0) {
      const x0 = p.x - HALF_W - 0.1, x1 = p.x + HALF_W + 0.1, z0 = p.z - HALF_W - 0.1, z1 = p.z + HALF_W + 0.1;
      let hit = false;
      for (let y = Math.floor(p.y + 0.1); y <= Math.floor(p.y + 1.5) && !hit; y++) {
        for (const x of [x0, x1]) for (const z of [z0, z1]) if (w.getBlock(x, y, z) === BLOCK.cactus) hit = true;
      }
      if (hit) { this._cactusTick = 0.5; stats?.damage?.(1, 'cactus'); } else this._cactusTick = 0.1;
    }
    // void
    if (p.y < -30) { stats?.damage?.(4, 'void'); if (p.y < -60) this._toSpawn(); }
  }

  // ---- interaction ------------------------------------------------------------------------------------------------
  _toolOf(slot) { const it = slot ? ITEMS[slot.id] : null; return it?.tool || null; }

  breakTime(blockId, slot) {
    const b = BLOCKS[blockId];
    if (!b || b.hardness < 0) return Infinity;
    if (b.hardness === 0) return 0;
    const tool = this._toolOf(slot);
    const matches = !!(tool && b.tool && tool.type === b.tool);
    let harvest = !b.tool || b.minTier === 0 || (matches && tool.tier >= b.minTier);
    let speed = matches ? tool.speed : 1;
    if (slot && slot.id === ITEM.shears && (b.name.endsWith('_leaves') || b.name.endsWith('_wool') || b.name === 'tall_grass' || b.name === 'fern')) { speed = 8; harvest = true; }
    let t = b.hardness * (harvest ? 1.5 : 5) / speed;
    if (!this.onGround && !this.flying) t *= 5;
    if (this.headInWater) t *= 5;
    return t;
  }

  _interact(dt) {
    const g = this.game, w = g.world;
    this.getEye(_o); this.getDir(_d);
    const hit = w.raycast(_o, _d, REACH);
    this.target = hit;
    if (hit) { this.outline.visible = true; this.outline.position.set(hit.x + 0.5, hit.y + 0.5, hit.z + 0.5); } else this.outline.visible = false;

    // attack / mine
    if (this.mouse.left || this._attackPressed) {
      const mh = g.mobs?.raycast?.(_o, _d, REACH);
      const mob = mh?.mob || null;
      const mobDist = mh?.dist ?? Infinity;
      if (mob && (!hit || mobDist <= hit.dist + 0.01)) {
        this._stopMining();
        if (this.attackCd <= 0) this._attack(mob, mobDist);
      } else if (hit && this.mouse.left) this._mine(hit, dt);
      else this._stopMining();
    } else this._stopMining();
    this._attackPressed = false;

    // use item
    const slot = g.inventory?.getSelected?.();
    const item = slot ? ITEMS[slot.id] : null;
    if (this._usePressed && !this.mouse.right && !item?.food && this.useCd <= 0) this.useSelected(hit);
    else if (this.mouse.right) {
      if (item?.food) {
        if (g.stats?.canEat?.(slot.id)) {
          if (this.eatingId !== slot.id) { this.eatingId = slot.id; this.eatTimer = 0; }
          this.eatTimer += dt;
          if (this.eatTimer > 0.2 && Math.floor(this.eatTimer * 5) !== Math.floor((this.eatTimer - dt) * 5)) this.held?.userData?.swing?.();
          if (this.eatTimer >= 1.6) {
            this.eatTimer = 0;
            if (g.stats.eat(slot.id)) g.inventory.consumeSelected(1);
          }
        } else this.eatTimer = 0;
      } else if (this._usePressed || this.useCd <= 0) {
        if (this.useCd <= 0) this.useSelected(hit);
      }
    } else this.eatTimer = 0;
    this._usePressed = false;
  }

  _stopMining() {
    if (this.mining) {
      this.mining = null;
      if (this.crack) { this.crack.setStage?.(-1); const m = this.crack.mesh || this.crack; m.visible = false; }
    }
  }

  _mine(hit, dt) {
    const g = this.game, w = g.world;
    const slot = g.inventory?.getSelected?.();
    let m = this.mining;
    if (!m || m.x !== hit.x || m.y !== hit.y || m.z !== hit.z || m.id !== hit.id) {
      this._stopMining();
      m = this.mining = { x: hit.x, y: hit.y, z: hit.z, id: hit.id, progress: 0, swing: 0 };
      if (this.crack) { this.crack.setBlock?.(hit.x, hit.y, hit.z); }
    }
    const t = this.breakTime(hit.id, slot);
    if (t === Infinity) return;
    if (this._breakCd > 0) return;
    m.swing -= dt;
    if (m.swing <= 0) { m.swing = 0.28; this.held?.userData?.swing?.(); }
    m.progress += t <= 0 ? 1 : dt / t;
    if (this.crack) {
      const stage = Math.min(9, Math.floor(m.progress * 10));
      const mesh = this.crack.mesh || this.crack;
      if (stage >= 0 && m.progress > 0.02) { mesh.visible = true; this.crack.setStage?.(stage); } else mesh.visible = false;
    }
    if (t > 0 && Math.floor(m.progress * 4) !== m._lastQ) {
      m._lastQ = Math.floor(m.progress * 4);
      g.events.emit('blockHit', { x: hit.x, y: hit.y, z: hit.z, id: hit.id });
    }
    if (m.progress >= 1) {
      this.breakBlock(hit.x, hit.y, hit.z);
      this._stopMining();
      this._breakCd = 0.25;
    }
  }

  // survival-correct block break (no timing); returns true if broken
  breakBlock(x, y, z) {
    const g = this.game, w = g.world;
    const id = w.getBlock(x, y, z);
    const b = BLOCKS[id];
    if (!b || id === 0 || b.hardness < 0) return false;
    const inv = g.inventory;
    const slot = inv?.getSelected?.();
    const tool = this._toolOf(slot);
    w.setBlock(x, y, z, 0);
    g.events.emit('blockBroken', { x, y, z, id, byPlayer: true });
    g.drops?.dropFromBlock?.(id, x, y, z, slot?.id || 0);
    if (tool && b.hardness > 0) inv.damageSelected?.(1);
    g.stats?.addExhaustion?.(0.005);
    this.held?.userData?.swing?.();
    const burst = g.models?.createParticleBurst?.(id, { x: x + 0.5, y: y + 0.5, z: z + 0.5 });
    if (burst) { g.scene.add(burst.object); this.particles.push(burst); }
    return true;
  }

  _attack(mob, dist) {
    const g = this.game;
    const slot = g.inventory?.getSelected?.();
    const tool = this._toolOf(slot);
    let dmg = tool ? Math.max(1, tool.damage || 1) : 1;
    const crit = !this.onGround && this.velocity.y < 0 && !this.inWater && !this.flying;
    if (crit) dmg *= 1.5;
    this.getDir(_v);
    mob.hurt?.(dmg, _v.clone(), 'player');
    g.events.emit('attack', { attacker: 'player', target: mob, damage: dmg });
    if (tool && slot) g.inventory.damageSelected?.(tool.type === 'sword' ? 1 : 2);
    g.stats?.addExhaustion?.(0.1);
    this.attackCd = 0.45;
    this.held?.userData?.swing?.();
  }

  pickBlock() {
    const g = this.game, t = this.target;
    if (!t || !g.inventory) return;
    const itemId = t.id < 256 ? t.id : 0;
    if (!itemId) return;
    for (let i = 0; i < 10; i++) if (g.inventory.slots[i]?.id === itemId) { g.inventory.setSelected(i); return; }
  }

  dropItem(all) {
    const g = this.game;
    g.drops?.dropSelected?.(!!all);
  }

  // right-click action for the selected item (or block interaction)
  useSelected(hit) {
    const g = this.game, w = g.world, inv = g.inventory;
    if (!hit) { this.getEye(_o); this.getDir(_d); hit = w.raycast(_o, _d, REACH); }
    const slot = inv?.getSelected?.();
    const item = slot ? ITEMS[slot.id] : null;
    this.useCd = 0.22;

    // block interaction (not when sneaking with an item in hand)
    if (hit && !(this.sneaking && slot)) {
      const id = hit.id;
      if (id === BLOCK.crafting_table) { g.ui?.openCrafting?.(); return true; }
      if (id === BLOCK.furnace) { g.ui?.openFurnace?.(hit.x, hit.y, hit.z); return true; }
      if (id === BLOCK.chest) { g.ui?.openChest?.(hit.x, hit.y, hit.z); return true; }
    }
    if (!slot || !item) return false;

    // buckets
    if (item.name === 'bucket') {
      this.getEye(_o); this.getDir(_d);
      const lh = w.raycast(_o, _d, REACH, { liquids: true });
      if (lh && LIQUID[lh.id] && w.getFluidLevel(lh.x, lh.y, lh.z) === 0) {
        const full = lh.id === BLOCK.water ? ITEM.water_bucket : ITEM.lava_bucket;
        w.setBlock(lh.x, lh.y, lh.z, 0);
        inv.setSlot(inv.selected, { id: full, count: 1 });
        this.held?.userData?.swing?.();
        return true;
      }
      return false;
    }
    if (item.places === 'water' || item.places === 'lava') {
      if (!hit) return false;
      const t = this._placeCell(hit);
      if (!t) return false;
      const fid = item.places === 'water' ? BLOCK.water : BLOCK.lava;
      if (!REPLACEABLE[w.getBlock(t.x, t.y, t.z)] && !LIQUID[w.getBlock(t.x, t.y, t.z)]) return false;
      w.setBlock(t.x, t.y, t.z, fid, { force: true, level: 0 });
      g.events.emit('splash', { pos: { x: t.x + 0.5, y: t.y + 0.5, z: t.z + 0.5 } });
      inv.setSlot(inv.selected, { id: ITEM.bucket, count: 1 });
      this.held?.userData?.swing?.();
      return true;
    }
    if (item.name === 'flint_and_steel') {
      if (!hit) return false;
      let ok = false;
      if (hit.id === BLOCK.tnt) ok = w.ignite(hit.x, hit.y, hit.z);
      else { const t = this._placeCell(hit); if (t) ok = w.ignite(t.x, t.y, t.z); }
      if (ok) { inv.damageSelected?.(1); this.held?.userData?.swing?.(); }
      return ok;
    }
    if (item.throwable) { this._throw(slot.id); return true; }
    if (item.food) return false; // handled by hold
    // block placement
    const bid = item.block ?? (slot.id < 256 ? slot.id : null);
    if (bid && hit) return this._place(hit, bid);
    return false;
  }

  _placeCell(hit) {
    const w = this.game.world;
    if (REPLACEABLE[hit.id] && !LIQUID[hit.id]) return { x: hit.x, y: hit.y, z: hit.z };
    return { x: hit.x + hit.nx, y: hit.y + hit.ny, z: hit.z + hit.nz };
  }

  _place(hit, bid) {
    const g = this.game, w = g.world;
    const t = this._placeCell(hit);
    if (t.y < 0 || t.y >= 128) return false;
    const cur = w.getBlock(t.x, t.y, t.z);
    if (!(cur === 0 || REPLACEABLE[cur])) return false;
    const def = BLOCKS[bid];
    if (!def) return false;
    if (def.solid) {
      // not inside the player
      const p = this.position;
      if (t.x + 1 > p.x - HALF_W && t.x < p.x + HALF_W && t.z + 1 > p.z - HALF_W && t.z < p.z + HALF_W && t.y + 1 > p.y && t.y < p.y + HEIGHT) return false;
    }
    // support rules
    const below = w.getBlock(t.x, t.y - 1, t.z);
    if (bid === BLOCK.cactus) { if (below !== BLOCK.sand && below !== BLOCK.red_sand && below !== BLOCK.cactus) return false; }
    else if (bid === BLOCK.sugar_cane) {
      if (below !== BLOCK.sugar_cane && below !== BLOCK.sand && below !== BLOCK.red_sand && below !== BLOCK.dirt && below !== BLOCK.grass_block && below !== BLOCK.podzol && below !== BLOCK.coarse_dirt) return false;
    } else if (bid === BLOCK.torch) {
      if (!SOLID[below] && !(SOLID[w.getBlock(t.x + 1, t.y, t.z)] || SOLID[w.getBlock(t.x - 1, t.y, t.z)] || SOLID[w.getBlock(t.x, t.y, t.z + 1)] || SOLID[w.getBlock(t.x, t.y, t.z - 1)])) return false;
    } else if (PLANT[bid]) { if (!SOLID[below]) return false; }
    if (bid === BLOCK.fire) return w.ignite(t.x, t.y, t.z);
    if (!w.setBlock(t.x, t.y, t.z, bid)) return false;
    g.events.emit('blockPlaced', { x: t.x, y: t.y, z: t.z, id: bid });
    g.inventory.consumeSelected?.(1);
    this.held?.userData?.swing?.();
    return true;
  }

  // ---- projectiles -------------------------------------------------------------------------------------------------
  _throw(itemId) {
    const g = this.game, inv = g.inventory;
    this.getEye(_o); this.getDir(_d);
    const vel = _d.clone().multiplyScalar(itemId === ITEM.ender_pearl ? 26 : 22);
    vel.y += 1.5;
    let mesh = null;
    try { mesh = g.models?.createDropMesh?.(itemId) || null; } catch (e) { mesh = null; }
    if (!mesh) mesh = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.2, 0.2), new THREE.MeshBasicMaterial({ color: itemId === ITEM.ender_pearl ? 0x1c5a4a : 0xffffff }));
    mesh.position.copy(_o).addScaledVector(_d, 0.5);
    g.scene.add(mesh);
    this.projectiles.push({ itemId, mesh, pos: mesh.position.clone(), vel, life: 6 });
    inv.consumeSelected?.(1);
    this.useCd = 0.35;
    this.held?.userData?.swing?.();
    g.events.emit('throw', { itemId });
  }

  _updateProjectiles(dt) {
    const g = this.game, w = g.world;
    for (let i = this.projectiles.length - 1; i >= 0; i--) {
      const pr = this.projectiles[i];
      pr.life -= dt;
      pr.vel.y -= 14 * dt;
      _d.copy(pr.vel).multiplyScalar(dt);
      const len = _d.length();
      let done = pr.life <= 0;
      if (len > 0) {
        _v.copy(_d).divideScalar(len);
        const bh = w.raycast(pr.pos, _v, len);
        const mh = g.mobs?.raycast?.(pr.pos, _v, len);
        if (mh?.mob && (!bh || mh.dist <= bh.dist)) {
          this._projectileHit(pr, pr.pos.clone().addScaledVector(_v, mh.dist), mh.mob, _v);
          done = true;
        } else if (bh) {
          this._projectileHit(pr, pr.pos.clone().addScaledVector(_v, Math.max(0, bh.dist - 0.1)), null, _v);
          done = true;
        } else pr.pos.add(_d);
      }
      pr.mesh.position.copy(pr.pos);
      pr.mesh.rotation.y += dt * 8;
      if (done) { g.scene.remove(pr.mesh); this.projectiles.splice(i, 1); }
    }
  }

  _projectileHit(pr, at, mob, dir) {
    const g = this.game;
    if (mob) {
      const dmg = pr.itemId === ITEM.snowball ? 1 : pr.itemId === ITEM.egg ? 0.5 : 1;
      mob.hurt?.(dmg, dir.clone(), 'player');
    }
    if (pr.itemId === ITEM.ender_pearl) {
      let x = at.x, y = at.y, z = at.z;
      let fy = Math.floor(y);
      // find a free spot at/above the landing point
      for (let k = 0; k < 6; k++) { if (!this._collides(x, fy + k, z)) { fy += k; break; } }
      this.teleport(x, fy + 0.02, z);
      g.stats?.damage?.(5, 'fall');
      g.events.emit('splash', { pos: { x, y, z } });
    } else if (pr.itemId === ITEM.snowball) {
      g.events.emit('splash', { pos: { x: at.x, y: at.y, z: at.z } });
    }
  }

  _updateParticles(dt) {
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      let alive = false;
      try { alive = p.update(dt); } catch (e) { alive = false; }
      if (!alive) { this.game.scene.remove(p.object); this.particles.splice(i, 1); }
    }
  }

  // ---- held item + camera ------------------------------------------------------------------------------------------
  _updateHeld(dt) {
    const g = this.game, inv = g.inventory;
    const slot = inv?.getSelected?.();
    const id = slot ? slot.id : 0;
    if (id !== this._heldId) {
      if (this.held) { g.camera.remove(this.held); this.held.traverse?.((o) => { o.geometry?.dispose?.(); }); this.held = null; }
      this._heldId = id;
      if (id && g.models?.createHeldItem) {
        try { this.held = g.models.createHeldItem(id); } catch (e) { this.held = null; }
        if (this.held) g.camera.add(this.held);
      }
    }
    this.held?.userData?.update?.(dt);
  }

  _updateCamera(dt = 0) {
    const cam = this.game.camera;
    let bobY = 0, bobX = 0;
    if (this.onGround && !this.flying) {
      const hs = Math.hypot(this.velocity.x, this.velocity.z);
      if (hs > 0.5) { bobY = Math.abs(Math.sin(this.bob)) * 0.045; bobX = Math.sin(this.bob) * 0.02; }
    }
    cam.position.set(this.position.x + bobX, this.position.y + this.eyeHeight + bobY, this.position.z);
    cam.rotation.y = this.yaw;
    cam.rotation.x = this.pitch;
    this.hurtTilt = Math.max(0, this.hurtTilt - dt * 4);
    cam.rotation.z = this.hurtTilt * 0.08;
    const target = 75 + (this.sprinting ? 8 : 0) + (this.flying && this.sprinting ? 6 : 0);
    if (Math.abs(this._fov - target) > 0.05) {
      this._fov += (target - this._fov) * Math.min(1, dt * 10 || 1);
      cam.fov = this._fov; cam.updateProjectionMatrix();
    }
  }
}
