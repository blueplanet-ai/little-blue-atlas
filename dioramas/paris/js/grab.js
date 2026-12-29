import * as THREE from 'three';
import * as config from './config.js';

const { MOUSE, TOUCH } = THREE;

// A larger map gives its edges as MAP, because its middle is not at 0, 0. Otherwise they come from its size
const SLAB = config.MAP ?? {
  minX: -config.WORLD_WIDTH / 2, maxX: config.WORLD_WIDTH / 2, minZ: -config.WORLD_DEPTH / 2, maxZ: config.WORLD_DEPTH / 2,
};
const EDGE = 75; // the middle of the view stays this far inside the slab
const MAX_REACH = 12; // times the camera height. Near the horizon one pixel would otherwise cover hundreds of meters

/**
 * Grab: dragging slides the land, and the spot that was grabbed stays under the pointer.
 * On while its button is on or the space bar is held. The right button, or two fingers, then turns the view.
 */
export function createGrab(camera, domElement, orbit, raycastTargets, isModelView) {
  let on = false;
  let held = false;
  let applied = false; // what the current drag uses: a switch waits until every button and finger is up
  let used = false; // whether something was dragged since the space bar went down
  let drag = null;
  let onChangeCb = null;
  const pointers = new Map();

  const raycaster = new THREE.Raycaster();
  const ndc = new THREE.Vector2();
  const from = new THREE.Vector3();
  const to = new THREE.Vector3();

  function refresh() {
    const wanted = (on || held) && isModelView();
    if (pointers.size === 0 && applied !== wanted) {
      applied = wanted;
      // OrbitControls still sees a slide, so its start event and its modifier keys work, but it moves nothing itself
      orbit.panSpeed = applied ? 0 : 1;
      orbit.mouseButtons.LEFT = applied ? MOUSE.PAN : MOUSE.ROTATE;
      orbit.mouseButtons.RIGHT = applied ? MOUSE.ROTATE : MOUSE.PAN;
      orbit.touches.ONE = applied ? TOUCH.PAN : TOUCH.ROTATE;
      orbit.touches.TWO = applied ? TOUCH.DOLLY_ROTATE : TOUCH.DOLLY_PAN;
    }
    domElement.classList.toggle('can-grab', wanted);
    domElement.classList.toggle('grabbing', Boolean(drag));
    onChangeCb?.(on && isModelView());
  }

  function aim(x, y) {
    const rect = domElement.getBoundingClientRect();
    ndc.set(((x - rect.left) / rect.width) * 2 - 1, -((y - rect.top) / rect.height) * 2 + 1);
    raycaster.setFromCamera(ndc, camera);
  }

  /** Where the pointer meets a level plane. */
  function pointOnPlane(x, y, planeY, out) {
    aim(x, y);
    const { direction: d } = raycaster.ray;
    const height = camera.position.y - planeY;
    const flat = Math.hypot(d.x, d.z);
    const reach = d.y < 0 ? Math.min((height * flat) / -d.y, height * MAX_REACH) : height * MAX_REACH;
    const k = flat > 1e-6 ? reach / flat : 0;
    return out.set(camera.position.x + d.x * k, planeY, camera.position.z + d.z * k);
  }

  function isShown(object) {
    for (let o = object; o; o = o.parent) if (!o.visible) return false;
    return true;
  }

  /** Height of whatever is under the pointer. A tower top near the camera would make every pixel a leap, so it stops halfway up. */
  function heightAt(x, y) {
    aim(x, y);
    const hit = raycaster.intersectObjects(raycastTargets, true).find((h) => isShown(h.object));
    const base = Math.min(orbit.target.y, camera.position.y - 5);
    return hit ? Math.min(hit.point.y, (base + camera.position.y) / 2) : base;
  }

  /** Drops what is left of an earlier turn, which would pull the land from under the pointer. */
  function stopGlide() {
    const pos = camera.position.clone();
    const target = orbit.target.clone();
    orbit.enableDamping = false;
    orbit.update();
    orbit.enableDamping = true;
    camera.position.copy(pos);
    orbit.target.copy(target);
    camera.lookAt(target);
    camera.updateMatrixWorld();
  }

  function start(id, { x, y }) {
    stopGlide();
    drag = { id, x, y, planeY: heightAt(x, y) };
  }

  domElement.addEventListener('pointerdown', (e) => {
    if (!isModelView()) return;
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pointers.size > 1) drag = null; // a second finger turns and zooms
    else if (applied && e.button === 0 && !(e.ctrlKey || e.metaKey || e.shiftKey)) start(e.pointerId, pointers.get(e.pointerId));
    refresh();
  });

  window.addEventListener('pointermove', (e) => {
    const pointer = pointers.get(e.pointerId);
    if (!pointer) return;
    pointer.x = e.clientX;
    pointer.y = e.clientY;
    if (held) used = true;
    if (drag?.id !== e.pointerId || !isModelView()) return;
    pointOnPlane(drag.x, drag.y, drag.planeY, from);
    pointOnPlane(e.clientX, e.clientY, drag.planeY, to);
    drag.x = e.clientX;
    drag.y = e.clientY;
    const { target } = orbit;
    const x = THREE.MathUtils.clamp(target.x + from.x - to.x, SLAB.minX + EDGE, SLAB.maxX - EDGE);
    const z = THREE.MathUtils.clamp(target.z + from.z - to.z, SLAB.minZ + EDGE, SLAB.maxZ - EDGE);
    camera.position.x += x - target.x;
    camera.position.z += z - target.z;
    target.x = x;
    target.z = z;
  });

  function release(e) {
    if (!pointers.delete(e.pointerId)) return;
    if (drag?.id === e.pointerId) drag = null;
    // One finger left after a turn: it grabs again
    if (applied && !drag && pointers.size === 1 && isModelView()) start(...pointers.entries().next().value);
    refresh();
  }
  window.addEventListener('pointerup', release);
  window.addEventListener('pointercancel', release);
  window.addEventListener('blur', () => hold(false));

  function set(value) {
    on = value;
    refresh();
  }

  /** The space bar grabs for as long as it is held. Returns whether anything was dragged meanwhile. */
  function hold(value) {
    if (value && !held) used = pointers.size > 0;
    held = value;
    refresh();
    return used;
  }

  return {
    set,
    hold,
    refresh,
    isOn: () => on,
    isDragging: () => Boolean(drag),
    onChange: (cb) => (onChangeCb = cb),
  };
}
