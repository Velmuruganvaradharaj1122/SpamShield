import footerHtml from './footer.html?raw';

export function mountFooter(root) {
  root.innerHTML = footerHtml;

  const wrap = root.querySelector('[data-footer-copy-wrap]');
  const toggleBtn = root.querySelector('[data-footer-preview-toggle]');
  const statusEl = root.querySelector('[data-footer-status]');

  const setOpen = (open) => {
    if (!wrap) return;
    wrap.classList.toggle('is-open', open);
    toggleBtn?.setAttribute('aria-expanded', String(open));
  };

  toggleBtn?.addEventListener('click', (event) => {
    event.stopPropagation();
    const isOpen = wrap?.classList.contains('is-open');
    setOpen(!isOpen);
  });

  // Close preview card cleanly when pressing Escape
  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && wrap) {
      setOpen(false);
      if (wrap.contains(document.activeElement)) {
        document.activeElement.blur();
      }
    }
  });

  // Dismiss preview card when tapping outside on touch devices
  document.addEventListener('click', (event) => {
    if (wrap && !wrap.contains(event.target)) {
      setOpen(false);
    }
  });

  return {
    setStatus(text) {
      if (statusEl && text) {
        statusEl.textContent = text;
      }
    },
  };
}
