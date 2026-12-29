import { readWeather } from './weather.js';

/**
 * The weather button and its panel: the real weather, the usual sky, or any weather to try out.
 * The same file in every city. ui.js passes in the city's name, place, time zone and units.
 */

// Made-up reports, in the same form as Open-Meteo's: [name, icon, weather code, cloud cover in %, wind in km/h]
const SIMULATED = {
  clear: ['Clear', 'sun', 0, 5, 8],
  cloudy: ['Overcast', 'cloud', 3, 97, 12],
  fog: ['Fog', 'fog', 45, 100, 6],
  windy: ['Windy', 'wind', 2, 45, 58],
  drizzle: ['Drizzle', 'rain', 53, 95, 12],
  rain: ['Rain', 'rain', 63, 100, 18],
  downpour: ['Heavy rain', 'rain', 65, 100, 30],
  storm: ['Thunderstorm', 'storm', 95, 100, 34],
  hail: ['Hail', 'hail', 99, 100, 24],
  ice: ['Freezing rain', 'ice', 67, 100, 14],
  snow: ['Snow', 'snow', 73, 100, 10],
  blizzard: ['Blizzard', 'snow', 75, 100, 62],
};

export const isSimulated = (id) => Object.hasOwn(SIMULATED, id ?? '');

const REFRESH = 10 * 60 * 1000;

/**
 * `city` is { name, lat, lon, timeZone, metric }. `apply(weather)` gets the weather, or null for the usual sky,
 * and `onLiveHour(hour)` the city's own time when a live report arrives. `onChange()` runs when the button or panel changes size.
 */
export function createWeatherMenu({ city, apply, onLiveHour, onChange }) {
  const button = document.getElementById('btn-weather');
  const panel = document.getElementById('weather-panel');
  const label = document.getElementById('weather-label');
  const note = document.getElementById('weather-note');
  const icon = button.querySelector('use');
  const usual = `How ${city.name} looks without weather.`;
  let choice = 'usual'; // 'usual', 'live' or a key of SIMULATED
  let timer = null;

  const choices = [...panel.querySelectorAll('[data-weather]')];
  const grid = document.getElementById('weather-grid');
  for (const [id, [name, ico]] of Object.entries(SIMULATED)) {
    const b = document.createElement('button');
    b.className = 'weather-choice';
    b.dataset.weather = id;
    b.innerHTML = `<svg class="ico" aria-hidden="true"><use href="#i-${ico}"/></svg>`;
    b.append(name);
    grid.append(b);
    choices.push(b);
  }

  function show(text, ico, line) {
    label.textContent = text;
    icon.setAttribute('href', `#i-${ico}`);
    note.textContent = line;
    button.classList.toggle('active', choice !== 'usual');
    for (const b of choices) {
      b.classList.toggle('active', b.dataset.weather === choice);
      b.setAttribute('aria-pressed', String(b.dataset.weather === choice));
    }
    onChange();
  }

  function cityHour() {
    const parts = new Intl.DateTimeFormat('en-GB', { timeZone: city.timeZone, hour: '2-digit', minute: '2-digit', hour12: false }).formatToParts(new Date());
    const part = (type) => Number(parts.find((p) => p.type === type).value);
    return (part('hour') % 24) + part('minute') / 60;
  }

  let request = 0;
  let hasReport = false; // whether the look on screen comes from a live report
  async function fetchLive() {
    const mine = ++request;
    const current = () => choice === 'live' && mine === request; // not if something else was picked while the report was on its way
    try {
      const fields = 'temperature_2m,weather_code,cloud_cover,wind_speed_10m,wind_direction_10m,precipitation,visibility';
      const units = city.metric ? '' : '&temperature_unit=fahrenheit';
      const res = await fetch(`https://api.open-meteo.com/v1/forecast?latitude=${city.lat}&longitude=${city.lon}&current=${fields}${units}`);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const weather = readWeather((await res.json()).current);
      if (!current()) return;
      apply(weather);
      hasReport = true;
      onLiveHour(cityHour());
      const now = `${weather.temperature}${city.metric ? '°C' : '°F'}, ${weather.label.toLowerCase()}`;
      const wind = city.metric ? `${Math.round(weather.windMs * 3.6)} km/h` : `${Math.round(weather.windMs / 0.44704)} mph`;
      show(now, weather.ico, `${city.name} right now: ${now}, wind ${wind}.`);
    } catch {
      if (!current()) return;
      if (!hasReport) apply(null); // not the simulated weather from before
      show('Weather unavailable', 'partly', 'The weather report did not load. It will try again in ten minutes.');
    }
  }

  function pick(id) {
    choice = id;
    clearInterval(timer);
    hasReport = false;
    if (id === 'live') {
      show('Loading…', 'partly', `Getting the weather in ${city.name}…`);
      fetchLive();
      timer = setInterval(fetchLive, REFRESH);
    } else if (isSimulated(id)) {
      const [name, ico, code, clouds, wind] = SIMULATED[id];
      apply(readWeather({ weather_code: code, cloud_cover: clouds, wind_speed_10m: wind, wind_direction_10m: 250, temperature_2m: 0 }));
      show(`Simulated: ${name.toLowerCase()}`, ico, `Simulated. This is not the weather in ${city.name} now.`);
    } else {
      choice = 'usual';
      apply(null);
      show('Weather', 'partly', usual);
    }
  }

  function setOpen(open) {
    panel.classList.toggle('hidden', !open);
    button.setAttribute('aria-expanded', String(open));
    onChange();
  }

  button.addEventListener('click', () => setOpen(panel.classList.contains('hidden')));
  panel.addEventListener('click', (e) => {
    const b = e.target.closest('[data-weather]');
    if (b) pick(b.dataset.weather);
  });
  show('Weather', 'partly', usual);

  return {
    panel,
    pick,
    close: () => setOpen(false),
    isLive: () => choice === 'live',
    /** The simulated weather, for share links and the note on phones. Null when the weather is real or off. */
    simulated: () => (isSimulated(choice) ? { id: choice, name: SIMULATED[choice][0], note: note.textContent } : null),
  };
}
