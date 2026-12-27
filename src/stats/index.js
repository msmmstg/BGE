// Health, hunger, saturation, exhaustion and air supply, Minecraft-style.
import { ITEMS, ITEM } from '../data/items.js';
import { BLOCK } from '../data/blocks.js';

export const MAX_HEALTH = 20;
export const MAX_HUNGER = 20;
export const MAX_AIR = 10;
const AIR_SECONDS_PER_BUBBLE = 1.5;
const INVULN_TIME = 0.5;

export class Stats {
  constructor(game) {
    this.game = game;
    this.maxHealth = MAX_HEALTH;
    this.health = MAX_HEALTH;
    this.hunger = MAX_HUNGER;
    this.saturation = 5;
    this.exhaustion = 0;
    this.air = MAX_AIR;
    this.dead = false;
    this.deathSource = null;
    this.invuln = 0;
    this.lastDamage = 0;
    this.hurtFlash = 0; // 0..1 for the damage vignette
    this.regenTimer = 0;
    this.starveTimer = 0;
    this.drownTimer = 0;
    this.regenBoost = 0; // seconds of extra regeneration (golden apple)
    this.hungerEffect = 0; // seconds of rotten-flesh hunger
    this.headUnderwater = false;
    this.headInLava = false;
    this._wasOnGround = true;
  }

  init() {
    const { events } = this.game;
    events.on('blockBroken', (e) => { if (e.byPlayer !== false) this.addExhaustion(0.005); });
    events.on('attack', (e) => { if (e.attacker === 'player') this.addExhaustion(0.1); });
  }

  get invulnerable() { return this.invuln > 0; }
  canSprint() { return this.hunger > 6 && !this.dead; }

  addExhaustion(n) { this.exhaustion = Math.min(40, this.exhaustion + n); }

  /** Returns the amount of damage actually applied. */
  damage(amount, source = 'generic') {
    if (this.dead || amount <= 0 || this.game.state.creative) return 0;
    // within the invulnerability window only the excess over the last hit applies
    if (this.invuln > 0) {
      if (amount <= this.lastDamage) return 0;
      const extra = amount - this.lastDamage;
      this.lastDamage = amount;
      return this._apply(extra, source);
    }
    this.invuln = INVULN_TIME;
    this.lastDamage = amount;
    return this._apply(amount, source);
  }

  _apply(amount, source) {
    this.health = Math.max(0, this.health - amount);
    this.hurtFlash = 1;
    this.addExhaustion(0.1);
    this.game.events.emit('playerHurt', { amount, source });
    if (this.health <= 0) this._die(source);
    return amount;
  }

  _die(source) {
    this.dead = true;
    this.deathSource = source;
    this.game.events.emit('playerDeath', { source });
  }

  heal(n) {
    if (this.dead || n <= 0) return;
    const before = this.health;
    this.health = Math.min(this.maxHealth, this.health + n);
    if (this.health > before) this.game.events.emit('playerHeal', { amount: this.health - before });
  }

  /** Eat a food item. Returns true if it can be (and was) eaten; caller removes the item. */
  eat(itemId) {
    const food = ITEMS[itemId]?.food;
    if (!food || this.dead) return false;
    const alwaysEdible = itemId === ITEM.golden_apple;
    if (this.hunger >= MAX_HUNGER && !alwaysEdible) return false;
    this.hunger = Math.min(MAX_HUNGER, this.hunger + food.hunger);
    this.saturation = Math.min(this.hunger, this.saturation + food.saturation);
    if (itemId === ITEM.golden_apple) this.regenBoost = 5;
    else if (itemId === ITEM.rotten_flesh && Math.random() < 0.8) this.hungerEffect = 30;
    this.game.events.emit('eat', { itemId });
    return true;
  }

  canEat(itemId) {
    return !!ITEMS[itemId]?.food && !this.dead && (this.hunger < MAX_HUNGER || itemId === ITEM.golden_apple);
  }

  respawn() {
    if (!this.dead) return;
    this.dead = false;
    this.deathSource = null;
    this.health = this.maxHealth;
    this.hunger = MAX_HUNGER;
    this.saturation = 5;
    this.exhaustion = 0;
    this.air = MAX_AIR;
    this.invuln = INVULN_TIME * 4;
    this.lastDamage = Infinity; // spawn protection
    this.regenTimer = this.starveTimer = this.drownTimer = this.regenBoost = this.hungerEffect = 0;
    this.hurtFlash = 0;
    this.game.events.emit('playerRespawn', {});
  }

  update(dt) {
    if (this.dead) return;
    if (this.invuln > 0) this.invuln = Math.max(0, this.invuln - dt);
    if (this.hurtFlash > 0) this.hurtFlash = Math.max(0, this.hurtFlash - dt * 2.5);
    this._movementExhaustion(dt);
    this._air(dt);
    this._hunger(dt);
  }

  _movementExhaustion(dt) {
    const p = this.game.player;
    if (!p || !p.position || !p.velocity) return;
    const onGround = p.onGround !== false;
    const hs = Math.hypot(p.velocity.x, p.velocity.z);
    if (this._wasOnGround && !onGround && p.velocity.y > 1) this.addExhaustion(p.sprinting ? 0.2 : 0.05);
    this._wasOnGround = onGround;
    if (p.flying) return;
    if (p.inWater) this.addExhaustion(0.01 * hs * dt);
    else if (p.sprinting && onGround) this.addExhaustion(0.1 * hs * dt);
    if (p.sprinting && !this.canSprint()) p.sprinting = false;
  }

  _blockAtHead() {
    const { player, world } = this.game;
    if (!player?.position || !world?.getBlock) return 0;
    const eye = player.eyeHeight ?? 1.62;
    return world.getBlock(Math.floor(player.position.x), Math.floor(player.position.y + eye), Math.floor(player.position.z));
  }

  _air(dt) {
    const b = this._blockAtHead();
    this.headUnderwater = b === BLOCK.water;
    this.headInLava = b === BLOCK.lava;
    if (this.headUnderwater && !this.game.player?.flying) {
      this.air = Math.max(0, this.air - dt / AIR_SECONDS_PER_BUBBLE);
      if (this.air <= 0) {
        this.drownTimer += dt;
        if (this.drownTimer >= 1) {
          this.drownTimer = 0;
          this.damage(2, 'drowning');
          this.invuln = 0; // drowning ticks are not subject to the hit window
        }
      }
    } else {
      this.drownTimer = 0;
      if (this.air < MAX_AIR) this.air = Math.min(MAX_AIR, this.air + dt * 6);
    }
  }

  _hunger(dt) {
    if (this.hungerEffect > 0) {
      this.hungerEffect -= dt;
      this.addExhaustion(0.1 * dt);
    }
    while (this.exhaustion >= 4) {
      this.exhaustion -= 4;
      if (this.saturation > 0) this.saturation = Math.max(0, this.saturation - 1);
      else this.hunger = Math.max(0, this.hunger - 1);
    }
    if (this.regenBoost > 0) {
      this.regenBoost -= dt;
      this.regenTimer += dt;
      if (this.regenTimer >= 1 && this.health < this.maxHealth) { this.regenTimer = 0; this.heal(1); }
      return;
    }
    if (this.hunger >= 18 && this.health < this.maxHealth) {
      const fast = this.hunger >= MAX_HUNGER && this.saturation > 0;
      this.regenTimer += dt;
      if (fast && this.regenTimer >= 0.5) {
        this.regenTimer = 0;
        const burn = Math.min(this.saturation, 6);
        this.heal(burn / 6);
        this.addExhaustion(burn);
      } else if (!fast && this.regenTimer >= 4) {
        this.regenTimer = 0;
        this.heal(1);
        this.addExhaustion(6);
      }
    } else if (this.hunger <= 0) {
      this.regenTimer = 0;
      this.starveTimer += dt;
      if (this.starveTimer >= 4) {
        this.starveTimer = 0;
        if (this.health > 1) {
          this.damage(1, 'starvation');
          this.invuln = 0;
        }
      }
    } else {
      this.regenTimer = 0;
      this.starveTimer = 0;
    }
  }
}
