import { isSimulated } from './weather_menu.js';
import { APPEARANCES } from './config.js';

// A view lives in the address after "#":
//   v = camera x, y, z and the point it looks at, t = hour of the day, s = season or holiday,
//   w = simulated weather

export function readSharedView() {
  const params = new URLSearchParams(window.location.hash.slice(1));

  const v = (params.get('v') ?? '').split(',').map(Number);
  const isView = v.length === 6 && v.every((n) => Number.isFinite(n) && Math.abs(n) < 20000);
  const hour = parseFloat(params.get('t'));
  const season = params.get('s');

  const view = {
    camera: isView ? { pos: v.slice(0, 3), tgt: v.slice(3) } : null,
    hour: Number.isFinite(hour) && hour >= 0 && hour <= 24 ? hour : null,
    appearance: Object.hasOwn(APPEARANCES, season ?? '') ? season : null,
    weather: isSimulated(params.get('w')) ? params.get('w') : null,
  };
  return view.camera || view.hour !== null || view.appearance || view.weather ? view : null;
}

export function buildShareLink({ camera, hour, appearance, weather }) {
  const parts = [
    `v=${[...camera.pos, ...camera.tgt].map((n) => Math.round(n)).join(',')}`,
    `t=${hour.toFixed(1)}`,
  ];
  if (appearance !== 'normal') parts.push(`s=${appearance}`);
  if (weather) parts.push(`w=${weather}`);
  return `${window.location.href.split(/[?#]/)[0]}#${parts.join('&')}`;
}
