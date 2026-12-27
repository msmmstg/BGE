import { CHUNK_SIZE as CS, WORLD_HEIGHT as WH, CHUNK_VOL } from './constants.js';
import { OPAQUE, ATT } from './blocktables.js';

export const chunkKey = (cx, cz) => (cx + 32768) * 65536 + (cz + 32768);

export class Chunk {
  constructor(cx, cz, blocks, biomes) {
    this.cx = cx; this.cz = cz; this.key = chunkKey(cx, cz);
    this.blocks = blocks;
    this.biomes = biomes;
    this.sky = new Uint8Array(CHUNK_VOL);
    this.blk = new Uint8Array(CHUNK_VOL);
    this.height = new Uint8Array(CS * CS); // 1 + y of highest sky-blocking block
    this.maxY = 0; // 1 + highest non-air y
    this.fluid = new Map(); // cell index -> flow level (absent = source)
    this.lit = false;
    this.dirty = false;
    this.mesh = null; // { opaque, trans }
    this.meshed = false;
    this.modified = false;
  }

  computeHeights() {
    const b = this.blocks;
    let maxY = 0;
    for (let z = 0; z < CS; z++) for (let x = 0; x < CS; x++) {
      const col = x + (z << 4);
      let h = 0;
      let y = WH - 1;
      for (; y >= 0; y--) {
        const id = b[col + (y << 8)];
        if (id !== 0) {
          if (y + 1 > maxY) maxY = y + 1;
          if (OPAQUE[id] || ATT[id]) { h = y + 1; break; }
        }
      }
      // keep scanning for maxY only if still needed
      this.height[col] = h;
    }
    // maxY: scan quickly layer-wise from the top
    let top = 0;
    for (let y = WH - 1; y >= 0 && !top; y--) {
      const base = y << 8;
      for (let i = 0; i < 256; i++) if (b[base + i] !== 0) { top = y + 1; break; }
    }
    this.maxY = top;
  }

  recomputeColumnHeight(x, z) {
    const col = x + (z << 4);
    let y = WH - 1;
    for (; y >= 0; y--) { const id = this.blocks[col + (y << 8)]; if (OPAQUE[id] || ATT[id]) break; }
    this.height[col] = y + 1;
  }
}
