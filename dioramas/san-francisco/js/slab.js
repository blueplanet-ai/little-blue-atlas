import * as config from './config.js';

/** Edges of the slab in metres. A larger map gives them as MAP, because its middle is not at 0, 0; otherwise they come from its size. */
export const SLAB = config.MAP ?? {
  minX: -config.WORLD_WIDTH / 2, maxX: config.WORLD_WIDTH / 2, minZ: -config.WORLD_DEPTH / 2, maxZ: config.WORLD_DEPTH / 2,
};

/** Metres from a point to the nearest edge of the slab, negative outside it. */
export const fromEdge = (x, z) => Math.min(x - SLAB.minX, SLAB.maxX - x, z - SLAB.minZ, SLAB.maxZ - z);
