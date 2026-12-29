// Names for the icon buttons, shown as soon as the pointer is on one or the keyboard reaches it.
// Browsers wait about a second before they show a title, so the title is taken over here.
const ICON_BUTTONS = '.circle-btn, .rail-btn, .circle-play, .mini-icon-btn, .mini-text-btn, .pad-btn, .bm-btn';

function takeTitle(el) {
  if (!el.title) return;
  el.dataset.tip = el.title;
  el.removeAttribute('title');
  if (!el.hasAttribute('aria-label') || el.dataset.tipNames) {
    el.setAttribute('aria-label', el.dataset.tip);
    el.dataset.tipNames = 'yes';
  }
}

export function initTips() {
  const tip = document.createElement('div');
  tip.className = 'tip';
  tip.setAttribute('aria-hidden', 'true'); // the buttons already carry the same words
  document.body.append(tip);
  document.querySelectorAll(ICON_BUTTONS).forEach(takeTitle);

  const hide = () => tip.classList.remove('on');
  function show(el) {
    takeTitle(el); // some buttons change their title while the page is open
    if (!el.dataset.tip) return;
    tip.textContent = el.dataset.tip;
    const r = el.getBoundingClientRect();
    const w = tip.offsetWidth, h = tip.offsetHeight, gap = 8;
    let x = r.left + r.width / 2 - w / 2;
    let y = r.top < window.innerHeight / 2 ? r.bottom + gap : r.top - h - gap;
    if (el.closest('.hud-right-rail')) {
      x = r.left - w - gap;
      y = r.top + r.height / 2 - h / 2;
    }
    tip.style.left = `${Math.max(gap, Math.min(window.innerWidth - w - gap, x))}px`;
    tip.style.top = `${y}px`;
    tip.classList.add('on');
  }

  document.addEventListener('pointerover', (e) => {
    const el = e.pointerType === 'mouse' && e.target.closest?.(ICON_BUTTONS);
    if (el) show(el); else hide();
  });
  document.addEventListener('focusin', (e) => {
    const el = e.target.closest?.(ICON_BUTTONS);
    if (el?.matches(':focus-visible')) show(el);
  });
  document.addEventListener('focusout', hide);
  document.addEventListener('pointerdown', hide, true);
  document.documentElement.addEventListener('pointerleave', hide);
}
