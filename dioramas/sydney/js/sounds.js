import * as THREE from 'three';
import { WORLD_WIDTH, WORLD_DEPTH, latLonToXZ } from './config.js';
import { GULL_FLOCKS } from './living.js';

/** What is heard in Sydney, for ../../shared/sound.js, which explains the list and makes the sounds. */

const FLOCKS = GULL_FLOCKS.map(({ lat, lon, height }) => { const { x, z } = latLonToXZ(lat, lon); return new THREE.Vector3(x, height, z); });
const QUAY = new THREE.Vector3(-134, 5, 200); // the promenade at Circular Quay, where people gather

export function listSounds({ transit, getElevation }) {
  return {
    water: { tone: 480, level: 0.5 },
    inCity: (x, z) => Math.abs(x) < WORLD_WIDTH / 2 && Math.abs(z) < WORLD_DEPTH / 2 && getElevation(x, z) > 0.5,
    fireworks: true,
    cars: transit.cars,
    rides: [
      { object: transit.boat, motor: 'ferry' },
      { object: transit.metro, motor: 'metro' },
    ],
    hums: [
      { sound: 'train', at: transit.metro.position, within: 600, level: 1.5 },
      // Heard from the views of these seasons, over a kilometre away across the water
      { sound: 'crowd', at: QUAY, season: 'vivid', within: 2600, reach: 900 },
      { sound: 'crowd', at: QUAY, season: 'nye', within: 2600, reach: 500 },
    ],
    calls: [
      { sound: 'gull', at: FLOCKS, when: ({ night }) => night < 0.7, within: 900, every: [5, 14] },
      { sound: 'shipHorn', at: transit.boat.position, within: 2200, every: [28, 55] },
      { sound: 'cheer', at: QUAY, season: 'nye', within: 2600, reach: 500, every: [6, 14] },
      // The spectator boats greet the yachts, see boxingday() in themes.js
      { sound: 'shipHorn', at: ({ spectators }) => spectators ?? null, any: true, season: 'boxingday', within: 2200, every: [7, 15], pitch: () => 150 + Math.random() * 90, blasts: () => 1 + Math.floor(Math.random() * 3) },
    ],
  };
}
