import { getCurrentRoute, navigate } from '../js/router.js';
import { isTourCompleted, markTourCompleted } from '../js/storage.js';
import { TOUR_STEPS } from '../js/tour-steps.js';

const RING_PAD = 6;
const VIEWPORT_MARGIN = 12;
const CARD_GAP = 14;

export function createSpotlightTour(root, { onFinishAction }) {
  let layer = null;
  let ring = null;
  let card = null;
  let counterEl = null;
  let titleEl = null;
  let textEl = null;
  let backBtn = null;
  let nextBtn = null;
  let skipBtn = null;

  let stepIndex = 0;
  let isActive = false;
  let activeTarget = null;
  let repositionRaf = 0;
  let settleTimer = 0;
  let previousFocus = null;

  function buildDom() {
    if (layer) return;

    layer = document.createElement('div');
    layer.className = 'tour-layer';
    layer.hidden = true;

    ring = document.createElement('div');
    ring.className = 'tour-ring';
    ring.setAttribute('aria-hidden', 'true');

    card = document.createElement('div');
    card.className = 'tour-card';
    card.setAttribute('role', 'dialog');
    card.setAttribute('aria-modal', 'false');
    card.setAttribute('aria-labelledby', 'spotlight-tour-title');

    const top = document.createElement('div');
    top.className = 'tour-card-top';

    counterEl = document.createElement('span');
    counterEl.className = 'tour-step-counter';

    skipBtn = document.createElement('button');
    skipBtn.type = 'button';
    skipBtn.className = 'tour-skip-btn';
    skipBtn.textContent = 'Skip';

    top.append(counterEl, skipBtn);

    titleEl = document.createElement('h2');
    titleEl.id = 'spotlight-tour-title';
    titleEl.className = 'tour-title';

    textEl = document.createElement('p');
    textEl.className = 'tour-text';

    const controls = document.createElement('div');
    controls.className = 'tour-controls';

    const right = document.createElement('div');
    right.className = 'tour-controls-right';

    backBtn = document.createElement('button');
    backBtn.type = 'button';
    backBtn.className = 'tour-btn tour-btn-back';
    backBtn.textContent = 'Back';

    nextBtn = document.createElement('button');
    nextBtn.type = 'button';
    nextBtn.className = 'tour-btn tour-btn-next';
    nextBtn.textContent = 'Next';

    right.append(backBtn, nextBtn);
    controls.append(right);
    card.append(top, titleEl, textEl, controls);
    layer.append(ring, card);
    root.append(layer);

    skipBtn.addEventListener('click', () => close(true));
    backBtn.addEventListener('click', () => goTo(stepIndex - 1));
    nextBtn.addEventListener('click', handleNext);
  }

  function getChromeBounds() {
    const nav = document.querySelector('.topbar');
    const footer = document.querySelector('.site-footer');
    const navRect = nav ? nav.getBoundingClientRect() : null;
    const isSidebar = navRect && navRect.left === 0 && navRect.width < window.innerWidth / 2;
    const headerBottom = navRect && !isSidebar ? navRect.bottom : 0;
    const safeLeft = isSidebar
      ? Math.max(VIEWPORT_MARGIN, navRect.right + VIEWPORT_MARGIN)
      : VIEWPORT_MARGIN;
    const footerTop = footer ? footer.getBoundingClientRect().top : window.innerHeight;
    return {
      safeTop: Math.max(VIEWPORT_MARGIN, headerBottom + VIEWPORT_MARGIN),
      safeBottom: Math.min(window.innerHeight - VIEWPORT_MARGIN, footerTop - VIEWPORT_MARGIN),
      safeLeft,
    };
  }

  function isVisibleRect(rect) {
    return rect && rect.width > 4 && rect.height > 4;
  }

  function resolveTarget(step) {
    const primary = document.querySelector(step.sel);
    if (primary && isVisibleRect(primary.getBoundingClientRect())) {
      return primary;
    }
    if (step.parent) {
      const fallback = document.querySelector(step.parent);
      if (fallback && isVisibleRect(fallback.getBoundingClientRect())) {
        return fallback;
      }
    }
    return primary || document.querySelector('.topbar') || document.body;
  }

  function clamp(value, min, max) {
    if (max < min) return min;
    return Math.min(Math.max(value, min), max);
  }

  function positionElements() {
    if (!isActive || !activeTarget) return;

    const vw = window.innerWidth;
    const { safeTop, safeBottom, safeLeft } = getChromeBounds();
    const raw = activeTarget.getBoundingClientRect();

    const ringLeft = clamp(raw.left - RING_PAD, 4, vw - 12);
    const ringTop = clamp(raw.top - RING_PAD, 4, window.innerHeight - 12);
    const ringWidth = Math.min(raw.width + RING_PAD * 2, vw - ringLeft - 4);
    const ringHeight = Math.min(raw.height + RING_PAD * 2, window.innerHeight - ringTop - 4);

    ring.style.left = `${Math.round(ringLeft)}px`;
    ring.style.top = `${Math.round(ringTop)}px`;
    ring.style.width = `${Math.round(Math.max(24, ringWidth))}px`;
    ring.style.height = `${Math.round(Math.max(24, ringHeight))}px`;

    // Measure unscaled card size dynamically after content update
    const cardW = card.offsetWidth || Math.min(390, vw - 24);
    const cardH = card.offsetHeight || 180;

    // Prefer placing below target if space allows within safe bounds, otherwise above
    const spaceBelow = safeBottom - (ringTop + ringHeight + CARD_GAP);
    const spaceAbove = ringTop - CARD_GAP - safeTop;

    let cardTop;
    if (spaceBelow >= cardH) {
      cardTop = ringTop + ringHeight + CARD_GAP;
    } else if (spaceAbove >= cardH) {
      cardTop = ringTop - CARD_GAP - cardH;
    } else if (spaceBelow >= spaceAbove) {
      cardTop = safeBottom - cardH;
    } else {
      cardTop = safeTop;
    }

    cardTop = clamp(cardTop, safeTop, safeBottom - cardH);

    const idealLeft = ringLeft + ringWidth / 2 - cardW / 2;
    const cardLeft = clamp(idealLeft, safeLeft, vw - cardW - VIEWPORT_MARGIN);

    card.style.left = `${Math.round(cardLeft)}px`;
    card.style.top = `${Math.round(cardTop)}px`;
  }

  function schedulePosition() {
    if (!isActive) return;
    if (repositionRaf) window.cancelAnimationFrame(repositionRaf);
    repositionRaf = window.requestAnimationFrame(positionElements);
  }

  function scrollTargetIntoSafeView(el) {
    const style = window.getComputedStyle(el);
    if (style.position === 'sticky' || style.position === 'fixed') {
      return;
    }
    const { safeTop, safeBottom } = getChromeBounds();
    const rect = el.getBoundingClientRect();
    if (rect.top >= safeTop && rect.bottom <= safeBottom) {
      return;
    }

    const prefersReduced =
      window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    el.scrollIntoView({
      block: 'center',
      inline: 'nearest',
      behavior: prefersReduced ? 'auto' : 'smooth',
    });
  }

  async function renderStep() {
    const step = TOUR_STEPS[stepIndex];
    if (!step) {
      close(true);
      return;
    }

    if (getCurrentRoute() !== step.view) {
      await navigate(step.view);
    }

    if (!isActive) return;

    const total = TOUR_STEPS.length;
    counterEl.textContent = `Step ${stepIndex + 1} of ${total}`;
    titleEl.textContent = step.title;
    textEl.textContent = step.text;
    backBtn.hidden = stepIndex === 0;

    const isLast = stepIndex === total - 1;
    nextBtn.textContent = isLast ? step.finishLabel || 'Finish' : 'Next';

    // Wait one frame for view mount, then resolve target & scroll into safe view
    window.requestAnimationFrame(() => {
      if (!isActive) return;
      activeTarget = resolveTarget(step);
      scrollTargetIntoSafeView(activeTarget);
      positionElements();

      // Re-measure after smooth scroll and view transition settle
      if (settleTimer) window.clearTimeout(settleTimer);
      settleTimer = window.setTimeout(() => {
        if (!isActive) return;
        activeTarget = resolveTarget(step);
        positionElements();
        nextBtn.focus({ preventScroll: true });
      }, 280);
    });
  }

  function goTo(index) {
    stepIndex = clamp(index, 0, TOUR_STEPS.length - 1);
    renderStep();
  }

  async function handleNext() {
    const isLast = stepIndex >= TOUR_STEPS.length - 1;
    if (isLast) {
      const action = onFinishAction;
      close(true);
      if (typeof action === 'function') {
        await action();
      }
      return;
    }
    goTo(stepIndex + 1);
  }

  function onKeydown(event) {
    if (!isActive) return;
    if (event.key === 'Escape') {
      event.preventDefault();
      close(true);
    }
  }

  function start({ force = false } = {}) {
    if (!force && isTourCompleted()) return;
    buildDom();

    previousFocus = document.activeElement;
    isActive = true;
    stepIndex = 0;
    layer.hidden = false;

    window.addEventListener('resize', schedulePosition);
    window.addEventListener('scroll', schedulePosition, true);
    document.addEventListener('keydown', onKeydown);

    renderStep();
  }

  function close(persist = true) {
    if (!isActive) return;
    isActive = false;
    activeTarget = null;
    if (settleTimer) window.clearTimeout(settleTimer);
    if (repositionRaf) window.cancelAnimationFrame(repositionRaf);

    if (layer) layer.hidden = true;

    window.removeEventListener('resize', schedulePosition);
    window.removeEventListener('scroll', schedulePosition, true);
    document.removeEventListener('keydown', onKeydown);

    if (persist) {
      markTourCompleted();
    }

    if (previousFocus && typeof previousFocus.focus === 'function') {
      previousFocus.focus({ preventScroll: true });
    }
    previousFocus = null;
  }

  function maybeAutoStart() {
    // Only auto-launch once on the default home route — never override deep-links
    if (getCurrentRoute() !== '/') return;
    if (isTourCompleted()) return;
    window.setTimeout(() => {
      if (getCurrentRoute() === '/' && !isTourCompleted()) {
        start({ force: false });
      }
    }, 360);
  }

  return {
    start: () => start({ force: true }),
    close,
    maybeAutoStart,
    isActive: () => isActive,
  };
}
