import * as THREE from 'three';
import { MAP, PIER39_DECK, latLonToXZ } from './config.js';
import { FLOCKS, PARROTS } from './living.js';

/** What is heard in San Francisco, for ../../shared/sound.js, which explains the list and makes the sounds. */

const at = ({ lat, lon }, y) => { const { x, z } = latLonToXZ(lat, lon); return new THREE.Vector3(x, y, z); };

// K-Dock, measured along Pier 39's own axes in landmarks.js
const pier = latLonToXZ(37.80979, -122.41024);
const [cos, sin] = [Math.cos(PIER39_DECK.bearing), Math.sin(PIER39_DECK.bearing)];
const onPier = (x, z, y) => new THREE.Vector3(pier.x + x * cos + z * sin, y, pier.z - x * sin + z * cos);
const PARADE = new THREE.Line3(new THREE.Vector3(866, 6, 146), new THREE.Vector3(-699, 20, 1705)); // Market Street

const MOTOR_OF = {
  Car: 'car',
  SUV: 'suv',
  Taxi: 'car',
  'Delivery van': 'van',
  Robotaxi: 'electricCar',
  Bus: 'bus',
  'Historic streetcar': 'streetcar',
  'Cable car': 'cableCar',
  'Bay ferry': 'ferry',
};

export function listSounds({ transit, getElevation }) {
  const positions = (label) => transit.vehicles.filter((v) => v.label === label).map((v) => v.object.position);
  const streetcars = transit.vehicles.filter((v) => v.label === 'Historic streetcar');
  const byDay = ({ night }) => night < 0.7; // the birds settle for the night

  return {
    water: { tone: 520, level: 0.6 },
    inCity: (x, z) => x > MAP.minX && x < MAP.maxX && z > MAP.minZ && z < MAP.maxZ && getElevation(x, z) > 0.5,
    fireworks: true,
    cars: transit.vehicles.filter((v) => v.keep).map((v) => ({ position: v.object.position, isOut: v.isOut })),
    rides: transit.vehicles.map((v) => ({ object: v.object, motor: MOTOR_OF[v.label] })),
    hums: [
      { sound: 'crowd', at: PARADE, season: 'pride' },
    ],
    calls: [
      { sound: 'cheer', at: PARADE, season: 'pride', within: 1424, every: [4, 10] },
      { sound: 'gull', at: FLOCKS.map((f) => at(f, f.height)), when: byDay, within: 1600, every: [7, 19] },
      { sound: 'parrots', at: at(PARROTS[0], PARROTS[0].height), when: byDay, within: 450, every: [9, 22] },
      { sound: 'foghorn', when: ({ fog }) => fog > 0.25, every: [20, 45] },
      { sound: 'seaLion', at: onPier(-68, -108, 3), within: 814, every: ({ night }) => (night > 0.7 ? [3, 9] : [0.8, 3]) },
      { sound: 'cableBell', at: positions('Cable car'), within: 260, every: [9, 18] },
      // Streetcars that are off the map or, in Pride, off the street stay silent
      { sound: 'streetcarGong', at: () => streetcars.filter((v) => v.isOut()).map((v) => v.object.position), within: 260, every: [9, 20] },
      { sound: 'shipHorn', at: positions('Bay ferry'), within: 1500, every: [40, 90] },
      // Fleet Week's parade ships
      {
        sound: 'shipHorn',
        at: ({ ships }) => ships?.filter((s) => s.visible).map((s) => s.position) ?? null,
        any: true,
        every: [14, 32],
        pitch: () => 78 + Math.random() * 40,
        blasts: () => (Math.random() < 0.3 ? 3 : 1),
      },
      { sound: 'lunarDrums', at: new THREE.Vector3(84, 40, 223), season: 'lunar', within: 1500, every: [16, 28] }, // under the lanterns on Grant Avenue
      { sound: 'jingleBells', at: new THREE.Vector3(-307, 15, -1747), season: 'christmas', when: ({ bursts }) => !bursts.length, within: 1200, every: [18, 34] }, // Pier 39's tree
    ],
  };
}
