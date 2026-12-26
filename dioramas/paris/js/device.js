// Phones and tablets get a lighter version of the same scene. ?quality=high or ?quality=lite forces one.
const forced = new URLSearchParams(window.location.search).get('quality');

export const isTouch = window.matchMedia('(pointer: coarse)').matches;
export const isLite = forced ? forced === 'lite' : isTouch;
export const prefersCalm = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

const settings = isLite
  ? { maxPixelRatio: 1.75, minPixelRatio: 0.9, shadowMap: 1024, shadowEvery: 6, facadeSize: 512, treeDetail: 0 }
  : { maxPixelRatio: 2, minPixelRatio: 1, shadowMap: 2048, shadowEvery: 3, facadeSize: 1024, treeDetail: 1 };

// A forced quality also stops main.js from lowering the resolution on slow devices
export const QUALITY = { ...settings, fixed: Boolean(forced) };
