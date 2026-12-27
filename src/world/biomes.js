// Biome definitions. Grass/foliage tints are MC-like multipliers (hex RGB).
export const BIOME_DEFS = [
  { name: 'plains', temp: 0.8, humidity: 0.4, grass: 0x91bd59, foliage: 0x77ab2f, friendly: true },
  { name: 'forest', temp: 0.7, humidity: 0.8, grass: 0x79c05a, foliage: 0x59ae30, friendly: true },
  { name: 'birch_forest', temp: 0.6, humidity: 0.6, grass: 0x88bb67, foliage: 0x6ba941, friendly: true },
  { name: 'taiga', temp: 0.25, humidity: 0.8, grass: 0x86b783, foliage: 0x68a464, friendly: true },
  { name: 'snowy_tundra', temp: 0.0, humidity: 0.5, grass: 0x80b497, foliage: 0x60a17b, friendly: true },
  { name: 'desert', temp: 2.0, humidity: 0.0, grass: 0xbfb755, foliage: 0xaea42a, friendly: false },
  { name: 'savanna', temp: 1.2, humidity: 0.0, grass: 0xbfb755, foliage: 0xaea42a, friendly: true },
  { name: 'jungle', temp: 0.95, humidity: 0.9, grass: 0x59c93c, foliage: 0x30bb0b, friendly: false },
  { name: 'swamp', temp: 0.8, humidity: 0.9, grass: 0x6a7039, foliage: 0x6a7039, friendly: false },
  { name: 'mountains', temp: 0.2, humidity: 0.3, grass: 0x8ab689, foliage: 0x6da36b, friendly: false },
  { name: 'badlands', temp: 2.0, humidity: 0.0, grass: 0x90814d, foliage: 0x9e814d, friendly: false },
  { name: 'mushroom_fields', temp: 0.9, humidity: 1.0, grass: 0x55c93f, foliage: 0x2bbb0f, friendly: false },
  { name: 'ocean', temp: 0.5, humidity: 0.5, grass: 0x8eb971, foliage: 0x71a74d, friendly: false },
  { name: 'beach', temp: 0.8, humidity: 0.4, grass: 0x91bd59, foliage: 0x77ab2f, friendly: false },
  { name: 'river', temp: 0.5, humidity: 0.5, grass: 0x8ebf63, foliage: 0x71a74d, friendly: false },
  { name: 'deep_ocean', temp: 0.5, humidity: 0.5, grass: 0x8eb971, foliage: 0x71a74d, friendly: false },
];
export const BIOME = {};
export const BIOMES = BIOME_DEFS.map((b, i) => {
  const o = { id: i, ...b, grassRGB: [(b.grass >> 16 & 255) / 255, (b.grass >> 8 & 255) / 255, (b.grass & 255) / 255], foliageRGB: [(b.foliage >> 16 & 255) / 255, (b.foliage >> 8 & 255) / 255, (b.foliage & 255) / 255] };
  BIOME[b.name] = i;
  return o;
});
