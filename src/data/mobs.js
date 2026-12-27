// Mob species registry (Conductor-owned contract).
// kind: passive (flees/wanders), neutral (attacks only when provoked), hostile (hunts the player).
// size: [width, height] in metres (blocks are 1 m). drops: [itemName, min, max].
// sound: audio key prefix used by game.audio.playMobSound(species, 'idle'|'hurt'|'death').
export const MOBS = {
  pig:      { kind: 'passive', hp: 10, speed: 1.6, size: [0.9, 0.9], drops: [['raw_porkchop', 1, 3]], sound: 'oink', spawn: { time: 'day', biomes: ['plains', 'forest', 'birch_forest', 'savanna', 'jungle', 'swamp'] } },
  sheep:    { kind: 'passive', hp: 8, speed: 1.5, size: [0.9, 1.3], drops: [['white_wool', 1, 1], ['raw_mutton', 1, 2]], sound: 'baa', spawn: { time: 'day', biomes: ['plains', 'forest', 'birch_forest', 'mountains', 'taiga', 'snowy_tundra'] } },
  cow:      { kind: 'passive', hp: 10, speed: 1.4, size: [0.9, 1.4], drops: [['leather', 0, 2], ['raw_beef', 1, 3]], sound: 'moo', spawn: { time: 'day', biomes: ['plains', 'forest', 'birch_forest', 'savanna', 'mushroom_fields', 'taiga'] } },
  chicken:  { kind: 'passive', hp: 4, speed: 1.4, size: [0.4, 0.7], drops: [['feather', 0, 2], ['raw_chicken', 1, 1]], sound: 'cluck', spawn: { time: 'day', biomes: ['plains', 'forest', 'birch_forest', 'jungle', 'savanna'] } },
  wolf:     { kind: 'neutral', hp: 8, speed: 3.2, size: [0.6, 0.85], damage: 3, drops: [], sound: 'growl', spawn: { time: 'day', biomes: ['forest', 'taiga', 'snowy_tundra', 'birch_forest'] } },
  enderman: { kind: 'neutral', hp: 40, speed: 3.6, size: [0.6, 2.9], damage: 7, drops: [['ender_pearl', 0, 1]], sound: 'enderman', spawn: { time: 'night', biomes: ['*'] } },
  zombie:   { kind: 'hostile', hp: 20, speed: 2.3, size: [0.6, 1.8], damage: 3, drops: [['rotten_flesh', 0, 2]], sound: 'zombie', burnsInSun: true, spawn: { time: 'night', biomes: ['*'] } },
  skeleton: { kind: 'hostile', hp: 20, speed: 2.4, size: [0.6, 1.8], damage: 2, ranged: true, drops: [['bone', 0, 2], ['arrow', 0, 2]], sound: 'skeleton', burnsInSun: true, spawn: { time: 'night', biomes: ['*'] } },
  creeper:  { kind: 'hostile', hp: 20, speed: 2.2, size: [0.6, 1.7], damage: 0, explodes: true, drops: [['gunpowder', 0, 2]], sound: 'creeper', spawn: { time: 'night', biomes: ['*'] } },
  spider:   { kind: 'hostile', hp: 16, speed: 3.0, size: [1.4, 0.9], damage: 2, neutralInDaylight: true, drops: [['string', 0, 2], ['spider_eye', 0, 1]], sound: 'spider', spawn: { time: 'night', biomes: ['*'] } },
};
export const MOB_NAMES = Object.keys(MOBS);
export const MOB_KINDS = ['passive', 'neutral', 'hostile'];
