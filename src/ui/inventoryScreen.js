// Inventory / 9x9 crafting / furnace / chest screen with drag & drop, shift-click, split, tooltips.
import { ITEMS } from '../data/items.js';
import { RECIPES } from '../inventory/crafting.js';
import { CHEST_SIZE } from '../inventory/index.js';
import { smeltResult, fuelTime, SMELT_TIME } from '../inventory/smelting.js';
import { renderSlot, makeSlot } from './hud.js';
import { iconURL, fallbackColor, itemLabel } from './sprites.js';

const el = (cls, parent, tag = 'div', text) => {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text !== undefined) e.textContent = text;
  parent?.appendChild(e);
  return e;
};
const maxStack = (id) => ITEMS[id]?.stack ?? 64;
const clone = (s) => (s ? { ...s } : null);

const TITLES = { inventory: 'Crafting  (9 x 9 grid)', crafting: 'Crafting Table  (9 x 9 grid)', furnace: 'Furnace', chest: 'Chest' };

export class InventoryScreen {
  constructor(game, root) {
    this.game = game;
    this.inv = game.inventory;
    this.mode = null;
    this.ctx = null;
    this.cursor = null;
    this.views = [];
    this.leftViews = [];
    this.paint = null;
    this.dragFrom = null;
    this.hover = null;
    this.match = null;
    this.lastView = null;
    this.dirty = true;
    this._timer = 0;
    this._bookVersion = -1;
    this.bookOpen = false;

    this.wrap = el('bc-inv-wrap hidden', root);
    this.panel = el('bc-panel', this.wrap);
    this.left = el('bc-col bc-left', this.panel);
    this.right = el('bc-col bc-right', this.panel);
    this.cursorEl = makeSlot(this.wrap, 'bc-cursor hidden');
    this.tip = el('bc-tip hidden', this.wrap);

    this.buildRight();

    this.wrap.addEventListener('contextmenu', (e) => e.preventDefault());
    this.wrap.addEventListener('mousedown', (e) => this.onDown(e));
    this.wrap.addEventListener('mouseover', (e) => this.onOver(e));
    this.wrap.addEventListener('mouseout', (e) => { if (!e.relatedTarget?.closest?.('.bc-slot')) this.hover = null, this.hideTip(); });
    window.addEventListener('mouseup', (e) => this.onUp(e));
    window.addEventListener('mousemove', (e) => this.onMove(e));
    game.events.on('inventoryChanged', () => { this.dirty = true; });
  }

  get isOpen() { return this.mode !== null; }

  // ---- building
  invView(index) {
    const inv = this.inv;
    return {
      kind: 'inv', index,
      get: () => inv.slots[index],
      set: (s) => inv.setSlot(index, s),
      accepts: () => true,
    };
  }

  mkView(parent, view, cls = '') {
    const e = makeSlot(parent, cls);
    e._view = view;
    view.el = e;
    return view;
  }

  buildRight() {
    el('', this.right, 'h3', 'Inventory').className = '';
    this.resultBox = el('bc-craft-row bc-out', this.right);
    const arrow = el('bc-arrow', this.resultBox, 'div', '→');
    this.outView = this.mkView(this.resultBox, {
      kind: 'output', output: true,
      get: () => this.match?.result ?? null,
    });
    this.outHint = el('bc-flabel', this.resultBox, 'div', '');
    arrow.style.marginLeft = 'calc(var(--u) * 2)';
    el('bc-hot-gap', this.right);

    const main = el('bc-grid', this.right);
    main.style.gridTemplateColumns = 'repeat(10, calc(var(--u) * 20))';
    for (let i = 10; i < 50; i++) this.views.push(this.mkView(main, this.invView(i)));
    el('bc-hot-gap', this.right);
    const hot = el('bc-grid', this.right);
    hot.style.gridTemplateColumns = 'repeat(10, calc(var(--u) * 20))';
    for (let i = 0; i < 10; i++) this.views.push(this.mkView(hot, this.invView(i)));
  }

  buildLeft() {
    this.left.textContent = '';
    this.leftViews = [];
    this.book = null;
    const head = el('', this.left);
    head.style.display = 'flex';
    head.style.justifyContent = 'space-between';
    head.style.alignItems = 'flex-start';
    el('', head, 'h3', TITLES[this.mode] ?? '');
    const inv = this.inv;
    const mode = this.mode;

    if (mode === 'inventory' || mode === 'crafting') {
      const btn = el('bc-tabbtn', head, 'button', 'Recipes');
      btn.addEventListener('click', () => this.toggleBook());
      this.gridBox = el('bc-grid', this.left);
      this.gridBox.style.gridTemplateColumns = 'repeat(9, calc(var(--u) * 20))';
      for (let i = 0; i < 81; i++) {
        this.leftViews.push(this.mkView(this.gridBox, {
          kind: 'grid', index: i,
          get: () => inv.craftGrid[i],
          set: (s) => { inv.craftGrid[i] = s && s.count > 0 ? s : null; inv._changed(); },
          accepts: () => true,
        }));
      }
      this.book = el('bc-list hidden', this.left);
      this.book.style.cssText = 'overflow-y:auto;width:calc(var(--u)*180);height:calc(var(--u)*180);background:#8b8b8b;padding:calc(var(--u)*2)';
      this.bookOpen = false;
    } else if (mode === 'furnace') {
      const f = this.ctx.state;
      const box = el('bc-furnace', this.left);
      const row = el('', box);
      row.style.cssText = 'display:flex;align-items:center;gap:calc(var(--u)*6)';
      const col = el('', row);
      col.style.cssText = 'display:flex;flex-direction:column;align-items:center;gap:calc(var(--u)*2)';
      el('bc-flabel', col, 'div', 'Input');
      const mk = (parent, key, accepts) => this.mkView(parent, {
        kind: 'furnace', key,
        get: () => f[key],
        set: (s) => { f[key] = s && s.count > 0 ? s : null; inv._changed(); },
        accepts,
        output: false,
      });
      this.leftViews.push(mk(col, 'input', (s) => !!smeltResult(s.id)));
      this.flame = el('bc-bar', col);
      this.flame.style.width = 'calc(var(--u) * 20)';
      el('', this.flame, 'i');
      el('bc-flabel', col, 'div', 'Fuel');
      this.leftViews.push(mk(col, 'fuel', (s) => fuelTime(s.id) > 0));
      const mid = el('', row);
      el('bc-arrow', mid, 'div', '→');
      this.prog = el('bc-bar progress', mid);
      el('', this.prog, 'i');
      const out = el('bc-out', row);
      const ov = mk(out, 'output', () => false);
      ov.takeOnly = true;
      this.leftViews.push(ov);
      el('bc-flabel', box, 'div', 'Smelts ores, food, sand, clay and logs. Fuel: coal, charcoal, wood.');
    } else if (mode === 'chest') {
      const chest = this.ctx.list;
      this.gridBox = el('bc-grid', this.left);
      this.gridBox.style.gridTemplateColumns = 'repeat(9, calc(var(--u) * 20))';
      for (let i = 0; i < CHEST_SIZE; i++) {
        this.leftViews.push(this.mkView(this.gridBox, {
          kind: 'chest', index: i,
          get: () => chest[i],
          set: (s) => { chest[i] = s && s.count > 0 ? s : null; inv._changed(); },
          accepts: () => true,
        }));
      }
    }
    this.resultBox.classList.toggle('hidden', mode !== 'inventory' && mode !== 'crafting');
  }

  // ---- open / close
  open(mode, ctx = {}) {
    this.mode = mode;
    this.ctx = ctx;
    this.buildLeft();
    this.wrap.classList.remove('hidden');
    this.fit();
    this.dirty = true;
    this.refresh();
  }

  close() {
    if (!this.mode) return;
    const { inv } = this;
    const { drops } = this.game;
    if (this.cursor) {
      const left = inv.add(this.cursor.id, this.cursor.count, this.cursor.damage);
      if (left > 0) drops?.dropStack({ ...this.cursor, count: left });
      this.cursor = null;
    }
    for (const s of inv.returnCraftGrid()) drops?.dropStack(s);
    this.mode = null;
    this.paint = this.dragFrom = null;
    this.wrap.classList.add('hidden');
    this.hideTip();
    this.left.textContent = '';
  }

  fit() {
    const maxW = window.innerWidth * 0.97, maxH = window.innerHeight * 0.97;
    for (let u = 4; u >= 1; u--) {
      this.wrap.style.setProperty('--u', `${u}px`);
      const r = this.panel.getBoundingClientRect();
      if (r.width <= maxW && r.height <= maxH) break;
    }
  }

  // ---- rendering
  refresh() {
    this.dirty = false;
    const { game } = this;
    if (this.mode === 'inventory' || this.mode === 'crafting') this.match = this.inv.craftOutput();
    else this.match = null;
    for (const v of this.views) renderSlot(game, v.el, v.get());
    for (const v of this.leftViews) renderSlot(game, v.el, v.get());
    renderSlot(game, this.outView.el, this.match?.result ?? null);
    this.outHint.textContent = this.match ? itemLabel(this.match.result.id) : 'Place ingredients in the grid';
    renderSlot(game, this.cursorEl, this.cursor);
    this.cursorEl.classList.toggle('hidden', !this.cursor);
    if (this.mode === 'furnace') {
      const f = this.ctx.state;
      this.flame.firstChild.style.width = f.burnMax > 0 ? `${(f.burn / f.burnMax) * 100}%` : '0%';
      this.prog.firstChild.style.width = `${Math.min(100, (f.progress / SMELT_TIME) * 100)}%`;
    }
    if (this.bookOpen) this.refreshBook();
  }

  update(dt) {
    if (!this.mode) return;
    this._timer += dt;
    if (this.dirty || (this.mode === 'furnace' && this._timer > 0.1)) {
      this._timer = 0;
      this.refresh();
    }
  }

  // ---- slot interactions
  canStack(a, b) { return a.id === b.id && maxStack(a.id) > 1 && !a.damage && !b.damage; }

  clickView(v, button) {
    if (v.output) return this.takeOutput(false);
    if (v.takeOnly) return this.takeFurnaceOutput(v);
    const cur = this.cursor, s = v.get();
    if (button === 0) {
      if (!cur) {
        if (s) { this.cursor = clone(s); v.set(null); }
      } else if (!s) {
        if (v.accepts(cur)) { v.set(cur); this.cursor = null; }
      } else if (this.canStack(s, cur)) {
        const n = Math.min(cur.count, maxStack(s.id) - s.count);
        if (n > 0) {
          v.set({ ...s, count: s.count + n });
          cur.count -= n;
          if (cur.count <= 0) this.cursor = null;
        }
      } else if (v.accepts(cur)) {
        v.set(cur);
        this.cursor = clone(s);
      }
    } else if (button === 2) {
      if (!cur) {
        if (s) {
          const take = Math.ceil(s.count / 2);
          this.cursor = { ...s, count: take };
          v.set(s.count - take > 0 ? { ...s, count: s.count - take } : null);
        }
      } else if (!s) {
        if (v.accepts(cur)) {
          v.set({ ...cur, count: 1 });
          if (--cur.count <= 0) this.cursor = null;
        }
      } else if (this.canStack(s, cur)) {
        if (s.count < maxStack(s.id)) {
          v.set({ ...s, count: s.count + 1 });
          if (--cur.count <= 0) this.cursor = null;
        }
      } else if (v.accepts(cur)) {
        v.set(cur);
        this.cursor = clone(s);
      }
    }
    this.refresh();
  }

  takeFurnaceOutput(v) {
    const s = v.get(), cur = this.cursor;
    if (!s) return;
    if (!cur) { this.cursor = clone(s); v.set(null); } else if (this.canStack(s, cur)) {
      const n = Math.min(s.count, maxStack(s.id) - cur.count);
      if (n > 0) { cur.count += n; v.set(s.count - n > 0 ? { ...s, count: s.count - n } : null); }
    }
    this.refresh();
  }

  takeOutput(shift) {
    const inv = this.inv;
    if (!inv.craftOutput()) return;
    if (!shift) {
      const m = inv.craftOutput();
      const res = m.result;
      const cur = this.cursor;
      if (cur && !(this.canStack(cur, res) && cur.count + res.count <= maxStack(res.id))) return;
      const made = inv.craftTake();
      if (cur) cur.count += made.count;
      else this.cursor = made;
      this.game.events.emit('crafted', { itemId: made.id, count: made.count });
    } else {
      for (let n = 0; n < 640; n++) {
        const m = inv.craftOutput();
        if (!m || !inv.canAdd(m.result.id, m.result.count)) break;
        const made = inv.craftTake();
        inv.add(made.id, made.count, made.damage);
        this.game.events.emit('crafted', { itemId: made.id, count: made.count });
      }
    }
    this.refresh();
  }

  /** Insert a stack into a list range; returns leftover count. */
  fillList(list, from, to, stack, accepts) {
    const max = maxStack(stack.id);
    let left = stack.count;
    if (max > 1 && !stack.damage) {
      for (let i = from; i < to && left > 0; i++) {
        const s = list[i];
        if (s && s.id === stack.id && !s.damage && s.count < max) {
          const n = Math.min(left, max - s.count);
          s.count += n;
          left -= n;
        }
      }
    }
    for (let i = from; i < to && left > 0; i++) {
      if (list[i] || (accepts && !accepts(i, stack))) continue;
      const n = Math.min(left, max);
      list[i] = { id: stack.id, count: n, ...(stack.damage ? { damage: stack.damage } : {}) };
      left -= n;
    }
    return left;
  }

  quickMove(v) {
    const inv = this.inv;
    const s = v.get();
    if (!s) return;
    let left = s.count;
    const stack = { ...s };
    if (v.kind === 'inv') {
      if (this.mode === 'furnace') {
        const f = this.ctx.state;
        const slot = smeltResult(s.id) ? 'input' : fuelTime(s.id) > 0 ? 'fuel' : null;
        if (slot) {
          const cur = f[slot];
          if (!cur) { f[slot] = { ...stack }; left = 0; } else if (this.canStack(cur, stack)) {
            const n = Math.min(left, maxStack(s.id) - cur.count);
            cur.count += n;
            left -= n;
          }
        }
      } else if (this.mode === 'chest') {
        left = this.fillList(this.ctx.list, 0, CHEST_SIZE, stack);
      }
      if (left === s.count) {
        left = v.index < 10 ? this.fillList(inv.slots, 10, 50, stack) : this.fillList(inv.slots, 0, 10, stack);
      }
    } else {
      left = inv.add(s.id, s.count, s.damage);
    }
    if (left === s.count) return;
    v.set(left > 0 ? { ...s, count: left } : null);
    inv._changed();
    this.refresh();
  }

  distribute() {
    const p = this.paint;
    const cur = this.cursor;
    const n = p.views.length;
    const per = p.button === 2 ? 1 : Math.max(1, Math.floor(p.count / n));
    for (const v of p.views) {
      if (!this.cursor) break;
      const s = v.get();
      let room;
      if (!s) room = v.accepts(cur) ? maxStack(cur.id) : 0;
      else room = this.canStack(s, cur) ? maxStack(s.id) - s.count : 0;
      const put = Math.min(per, room, this.cursor.count);
      if (put <= 0) continue;
      v.set(s ? { ...s, count: s.count + put } : { ...cur, count: put });
      this.cursor.count -= put;
      if (this.cursor.count <= 0) this.cursor = null;
    }
  }

  gather(v) {
    const cur = this.cursor;
    if (!cur || maxStack(cur.id) <= 1) return;
    const max = maxStack(cur.id);
    const lists = [...this.leftViews.filter((x) => x.kind !== 'furnace'), ...this.views].filter((x) => x.get()?.id === cur.id && !x.get().damage);
    lists.sort((a, b) => a.get().count - b.get().count);
    for (const x of lists) {
      if (cur.count >= max) break;
      const s = x.get();
      const n = Math.min(s.count, max - cur.count);
      cur.count += n;
      x.set(s.count - n > 0 ? { ...s, count: s.count - n } : null);
    }
    this.refresh();
  }

  dropCursor(all) {
    const cur = this.cursor;
    if (!cur) return;
    const n = all ? cur.count : 1;
    this.game.drops?.dropStack({ ...cur, count: n });
    cur.count -= n;
    if (cur.count <= 0) this.cursor = null;
    this.refresh();
  }

  // ---- DOM events
  viewOf(target) { return target?.closest?.('.bc-slot')?._view ?? null; }

  onDown(e) {
    if (!this.mode) return;
    e.preventDefault();
    if (e.target.closest?.('button, .bc-list')) return;
    const v = this.viewOf(e.target);
    const b = e.button;
    if (b === 1) return;
    this.hideTip();
    if (!v) {
      if (!this.panel.contains(e.target)) this.dropCursor(b === 0);
      return;
    }
    if (e.shiftKey && !this.cursor) {
      if (v.output) this.takeOutput(true);
      else this.quickMove(v);
      return;
    }
    if (v.output || v.takeOnly) { v.output ? this.takeOutput(false) : this.takeFurnaceOutput(v); return; }
    if (e.detail === 2 && b === 0 && this.cursor && this.lastView === v) { this.gather(v); return; }
    this.lastView = v;
    if (this.cursor) {
      this.paint = { button: b, views: [v], count: this.cursor.count };
    } else {
      this.clickView(v, b);
      this.dragFrom = this.cursor ? v : null;
      this.dragButton = b;
    }
  }

  onOver(e) {
    if (!this.mode) return;
    const v = this.viewOf(e.target);
    this.hover = v;
    if (!v) { this.hideTip(); return; }
    const p = this.paint;
    if (p && !p.views.includes(v) && !v.output && !v.takeOnly && this.cursor && v.accepts(this.cursor)) {
      p.views.push(v);
      if (p.views.length === 2) p.views[0].el.classList.add('paint');
      v.el.classList.add('paint');
    }
    if (!this.cursor && v.get()) this.showTip(v.get(), v, e); else this.hideTip();
  }

  onUp(e) {
    if (!this.mode) return;
    const p = this.paint;
    if (p) {
      this.paint = null;
      for (const v of p.views) v.el.classList.remove('paint');
      if (p.views.length >= 2) { this.distribute(); this.refresh(); } else this.clickView(p.views[0], p.button);
    } else if (this.dragFrom) {
      const from = this.dragFrom;
      this.dragFrom = null;
      const v = this.viewOf(e.target);
      if (v && v !== from && this.cursor && !v.output && !v.takeOnly) this.clickView(v, this.dragButton === 2 ? 2 : 0);
    }
  }

  onMove(e) {
    if (!this.mode) return;
    const r = this.wrap.getBoundingClientRect();
    this.cursorEl.style.transform = `translate(${e.clientX - r.left}px, ${e.clientY - r.top}px)`;
    if (!this.tip.classList.contains('hidden')) this.placeTip(e);
  }

  /** Keyboard while open: 1-9/0 swap hovered slot with hotbar slot, Q drops hovered item. Returns true if used. */
  onKey(e) {
    if (!this.mode) return false;
    const m = /^Digit(\d)$/.exec(e.code);
    const v = this.hover;
    if (m && v && v.kind === 'inv') {
      const hb = (Number(m[1]) + 9) % 10;
      if (hb !== v.index) {
        this.inv.swapSlots(hb, v.index);
        this.refresh();
      }
      return true;
    }
    if (e.code === 'KeyQ' && v && v.get() && !v.output) {
      const s = v.get();
      const n = e.ctrlKey ? s.count : 1;
      this.game.drops?.dropStack({ ...s, count: n });
      v.set(s.count - n > 0 ? { ...s, count: s.count - n } : null);
      this.refresh();
      return true;
    }
    return false;
  }

  // ---- tooltip
  showTip(stack, view, e) {
    const it = ITEMS[stack.id];
    const lines = [itemLabel(stack.id)];
    if (it?.tool?.durability) {
      const left = it.tool.durability - (stack.damage || 0);
      lines.push(`<span class="dim">Durability: ${left} / ${it.tool.durability}</span>`);
      if (it.tool.damage) lines.push(`<span class="dim">Attack damage: ${it.tool.damage}</span>`);
    }
    if (it?.food) lines.push(`<span class="good">Restores ${it.food.hunger} hunger</span>`);
    if (it?.stack) lines.push(`<span class="dim">Max stack: ${it.stack}</span>`);
    if (view.output) lines.push('<span class="dim">Click to craft, shift-click to craft all</span>');
    this.tip.innerHTML = lines.join('\n');
    this.tip.classList.remove('hidden');
    this.placeTip(e);
  }

  placeTip(e) {
    const r = this.wrap.getBoundingClientRect();
    const t = this.tip.getBoundingClientRect();
    let x = e.clientX - r.left + 14, y = e.clientY - r.top - 8;
    if (x + t.width > r.width) x = e.clientX - r.left - t.width - 8;
    if (y + t.height > r.height) y = r.height - t.height - 4;
    this.tip.style.left = `${x}px`;
    this.tip.style.top = `${y}px`;
  }

  hideTip() { this.tip.classList.add('hidden'); }

  // ---- recipe book
  toggleBook() {
    this.bookOpen = !this.bookOpen;
    this.gridBox.classList.toggle('hidden', this.bookOpen);
    this.book.classList.toggle('hidden', !this.bookOpen);
    this._bookVersion = -1;
    if (this.bookOpen) this.refreshBook();
  }

  recipeIngredients(r) {
    if (r.type === 'shaped') return r.cells.filter(Boolean);
    if (r.type === 'shapeless') return r.ings;
    return null;
  }

  /** Picks concrete item ids for a recipe from the inventory, or null if impossible. */
  planRecipe(r) {
    const need = this.recipeIngredients(r);
    if (!need) return null;
    const have = new Map();
    for (const s of this.inv.slots) if (s) have.set(s.id, (have.get(s.id) ?? 0) + s.count);
    const pick = [];
    for (const set of need) {
      let chosen = 0;
      for (const id of set) if ((have.get(id) ?? 0) > 0) { chosen = id; break; }
      if (!chosen) return { ok: false, pick: set.values().next().value };
      have.set(chosen, have.get(chosen) - 1);
      pick.push(chosen);
    }
    return { ok: true, picks: pick };
  }

  refreshBook() {
    if (this._bookVersion === this.inv.version && this.book.firstChild) return;
    this._bookVersion = this.inv.version;
    this.book.textContent = '';
    const rows = [];
    for (const r of RECIPES) {
      if (r.type === 'repair') continue;
      rows.push({ r, plan: this.planRecipe(r) });
    }
    rows.sort((a, b) => (b.plan.ok - a.plan.ok) || itemLabel(a.r.result.id).localeCompare(itemLabel(b.r.result.id)));
    for (const { r, plan } of rows) {
      const row = el(`bc-rec ${plan.ok ? 'ok' : 'no'}`, this.book);
      this.mini(row, r.result.id, r.result.count);
      el('', row, 'span', `${itemLabel(r.result.id)} ←`);
      const ings = r.type === 'shaped' ? r.cells.filter(Boolean) : r.ings;
      const counts = new Map();
      for (const set of ings) {
        const id = plan.ok ? plan.picks[ings.indexOf(set)] : set.values().next().value;
        const key = set.size > 1 ? `t${[...set][0]}` : id;
        const c = counts.get(key) ?? { id, n: 0 };
        c.n++;
        counts.set(key, c);
      }
      for (const { id, n } of counts.values()) this.mini(row, id, n);
      row.title = r.type === 'shaped' ? `Shaped ${r.w}x${r.h}` : 'Shapeless';
      row.addEventListener('click', () => this.fillRecipe(r));
    }
  }

  mini(parent, id, n) {
    const m = el('bc-mini', parent);
    const url = iconURL(this.game, id);
    if (url) m.style.backgroundImage = `url(${url})`;
    else m.style.backgroundColor = fallbackColor(id);
    if (n > 1) el('', m, 'span', String(n));
    m.title = itemLabel(id);
  }

  /** Clear the grid and lay the recipe out from the inventory (top-left aligned). */
  fillRecipe(r) {
    const inv = this.inv;
    const plan = this.planRecipe(r);
    if (!plan?.ok) return;
    for (const s of inv.returnCraftGrid()) this.game.drops?.dropStack(s);
    const grid = inv.craftGrid;
    let k = 0;
    const place = (cell, id) => {
      inv.remove(id, 1);
      grid[cell] = { id, count: 1 };
    };
    if (r.type === 'shaped') {
      for (let y = 0; y < r.h; y++) for (let x = 0; x < r.w; x++) if (r.cells[y * r.w + x]) place(y * 9 + x, plan.picks[k++]);
    } else for (const id of plan.picks) place(k++, id);
    inv._changed();
    this.toggleBook();
    this.refresh();
  }
}
