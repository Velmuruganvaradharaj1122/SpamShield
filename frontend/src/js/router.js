let activeRoutes = new Map();
let fallbackRoute = null;
let mountTarget = null;
let currentCleanup = null;
let currentPath = null;
let navigationListeners = new Set();

const basePath = import.meta.env.BASE_URL.replace(/\/+$/, '');

function normalizePath(path) {
  let clean = (path || '/').split('?')[0].split('#')[0];
  if (basePath && (clean === basePath || clean.startsWith(`${basePath}/`))) {
    clean = clean.slice(basePath.length) || '/';
  }
  if (!clean || clean === '/') return '/';
  return clean.replace(/\/+$/, '') || '/';
}

function publicPath(path) {
  return basePath ? `${basePath}${path === '/' ? '/' : path}` : path;
}

export function getCurrentRoute() {
  return normalizePath(window.location.pathname);
}

export function onRouteChange(listener) {
  navigationListeners.add(listener);
  return () => navigationListeners.delete(listener);
}

export async function renderRoute(path, { push = false, replace = false } = {}) {
  const targetPath = normalizePath(path);

  if (push && targetPath !== getCurrentRoute()) {
    window.history.pushState({ path: targetPath }, '', publicPath(targetPath));
  } else if (replace) {
    window.history.replaceState({ path: targetPath }, '', publicPath(targetPath));
  }

  const route = activeRoutes.get(targetPath) || fallbackRoute;
  if (!route || !mountTarget) return;

  if (typeof currentCleanup === 'function') {
    currentCleanup();
    currentCleanup = null;
  }

  currentPath = targetPath;
  document.title = route.title;

  document.querySelectorAll('[data-nav-path]').forEach((link) => {
    const isActive = link.getAttribute('data-nav-path') === targetPath;
    link.classList.toggle('is-active', isActive);
    if (isActive) {
      link.setAttribute('aria-current', 'page');
    } else {
      link.removeAttribute('aria-current');
    }
  });

  const cleanup = await route.render(mountTarget);
  if (typeof cleanup === 'function') {
    currentCleanup = cleanup;
  }

  window.scrollTo({ top: 0, behavior: 'auto' });

  navigationListeners.forEach((fn) => fn(targetPath));
}

export function navigate(path) {
  return renderRoute(path, { push: true });
}

export function initRouter({ container, routes, notFound }) {
  mountTarget = container;
  activeRoutes = new Map(routes.map((r) => [normalizePath(r.path), r]));
  fallbackRoute = notFound;

  document.addEventListener('click', (event) => {
    if (
      event.defaultPrevented ||
      event.button !== 0 ||
      event.metaKey ||
      event.ctrlKey ||
      event.shiftKey ||
      event.altKey
    ) {
      return;
    }

    const link = event.target.closest('a[data-route-link]');
    if (!link) return;

    const href = link.getAttribute('href');
    if (!href || href.startsWith('http') || href.startsWith('mailto:')) return;

    event.preventDefault();
    const targetPath = normalizePath(href);
    if (targetPath !== currentPath) {
      navigate(targetPath);
    } else {
      window.dispatchEvent(new CustomEvent('spamshield:same-route'));
    }
  });

  window.addEventListener('popstate', () => {
    renderRoute(window.location.pathname, { push: false });
  });

  return renderRoute(window.location.pathname, { push: false });
}
