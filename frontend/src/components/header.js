import headerHtml from './header.html?raw';
import { getHistory } from '../js/storage.js';
import { getCurrentTheme, toggleTheme } from '../js/theme.js';

export function mountHeader(root, { onOpenPalette, onStartTour }) {
  root.innerHTML = headerHtml;

  const logo = root.querySelector('[data-brand-logo]');
  if (logo) logo.src = `${import.meta.env.BASE_URL}favicon.svg`;

  const drawer = root.querySelector('#mobile-drawer');
  const menuBtn = root.querySelector('[data-mobile-menu-toggle]');
  const iconMenu = root.querySelector('[data-icon-menu]');
  const iconClose = root.querySelector('[data-icon-close]');
  const iconMoon = root.querySelector('[data-icon-moon]');
  const iconSun = root.querySelector('[data-icon-sun]');

  const setDrawerOpen = (open) => {
    if (!drawer || !menuBtn) return;
    drawer.hidden = !open;
    menuBtn.setAttribute('aria-expanded', String(open));
    if (iconMenu) iconMenu.hidden = open;
    if (iconClose) iconClose.hidden = !open;
  };

  const syncThemeIcons = (theme) => {
    const isDark = theme === 'dark';
    if (iconMoon) iconMoon.hidden = isDark;
    if (iconSun) iconSun.hidden = !isDark;
    const toggleBtn = root.querySelector('[data-theme-toggle]');
    if (toggleBtn) {
      toggleBtn.setAttribute(
        'aria-label',
        isDark ? 'Switch to light theme' : 'Switch to dark theme'
      );
    }
  };

  const syncHistoryBadges = (items = getHistory()) => {
    const count = items.length;
    root.querySelectorAll('[data-history-count]').forEach((badge) => {
      badge.textContent = String(count);
      badge.hidden = count === 0;
    });
  };

  syncThemeIcons(getCurrentTheme());
  syncHistoryBadges();

  menuBtn?.addEventListener('click', () => {
    setDrawerOpen(Boolean(drawer?.hidden));
  });

  root.querySelector('[data-theme-toggle]')?.addEventListener('click', () => {
    toggleTheme();
  });

  root.querySelectorAll('[data-open-palette]').forEach((btn) => {
    btn.addEventListener('click', () => {
      setDrawerOpen(false);
      onOpenPalette?.();
    });
  });

  root.querySelectorAll('[data-start-tour]').forEach((btn) => {
    btn.addEventListener('click', () => {
      setDrawerOpen(false);
      onStartTour?.();
    });
  });

  root.querySelectorAll('a[data-route-link]').forEach((link) => {
    link.addEventListener('click', () => setDrawerOpen(false));
  });

  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && drawer && !drawer.hidden) {
      setDrawerOpen(false);
    }
  });

  window.addEventListener('resize', () => {
    if (window.innerWidth > 900 && drawer && !drawer.hidden) {
      setDrawerOpen(false);
    }
  });

  window.addEventListener('spamshield:theme-change', (event) => {
    syncThemeIcons(event.detail);
  });

  window.addEventListener('spamshield:history-change', (event) => {
    syncHistoryBadges(event.detail);
  });

  window.addEventListener('spamshield:same-route', () => {
    setDrawerOpen(false);
  });

  return {
    setBrandName(name) {
      const el = root.querySelector('[data-brand-name]');
      if (el && name) el.textContent = name;
    },
    closeDrawer() {
      setDrawerOpen(false);
    },
  };
}
