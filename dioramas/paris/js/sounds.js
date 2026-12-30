import * as THREE from 'three';
import { WORLD_WIDTH, WORLD_DEPTH, latLonToXZ } from './config.js';

/** What is heard in Paris, for ../../shared/sound.js, which explains the list and makes the sounds. */

const at = (lat, lon, y) => { const { x, z } = latLonToXZ(lat, lon); return new THREE.Vector3(x, y, z); };

const BELL_TOWER = at(48.8529, 2.3494, 60); // the south tower of Notre-Dame, where the great bell Emmanuel hangs
// Where the cherry trees stand, see `orchards` in environment.js
const ORCHARDS = [at(48.8572, 2.2958, 12), at(48.8551, 2.2990, 12), at(48.85297, 2.3499, 12), at(48.8635, 2.3275, 12), at(48.8612, 2.2898, 12)];

export function listSounds({ transit, getElevation }) {
  return {
    water: { tone: 460, level: 0.42 }, // the Seine laps more softly than the sea
    inCity: (x, z) => Math.abs(x) < WORLD_WIDTH / 2 && Math.abs(z) < WORLD_DEPTH / 2 && getElevation(x, z) > 0.5,
    fireworks: true,
    cars: transit.cars,
    rides: [
      { object: transit.boat, motor: 'riverBoat' },
      { object: transit.metro, motor: 'metro' },
    ],
    hums: [
      { sound: 'train', at: transit.metro.position, within: 500 },
      { sound: 'cafe', at: ({ cafes }) => cafes ?? null, season: 'autumn', within: 900, level: 1.6 },
    ],
    calls: [
      { sound: 'notreDame', at: BELL_TOWER, every: [22, 45] },
      { sound: 'blackbird', at: ORCHARDS, season: 'spring', when: ({ night }) => night < 0.7, within: 1300, reach: 400, every: [3, 8] },
      // The tree at the Christmas market in the Tuileries, see christmas() in themes.js
      { sound: 'jingleBells', at: new THREE.Vector3(543, 12, -310), season: 'christmas', within: 1600, reach: 500, every: [16, 30] },
    ],
  };
}
