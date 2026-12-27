import { generateChunk } from './generator.js';
self.onmessage = (e) => {
  const { cx, cz, seed } = e.data;
  const r = generateChunk(seed, cx, cz);
  self.postMessage({ cx, cz, blocks: r.blocks, biomes: r.biomes }, [r.blocks.buffer, r.biomes.buffer]);
};
