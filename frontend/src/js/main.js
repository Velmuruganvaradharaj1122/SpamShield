const basePath = import.meta.env.BASE_URL.replace(/\/+$/, '');
const pageUrl = new URL(window.location.href);
const pagesRoute = pageUrl.searchParams.get('p');
if (pagesRoute !== null) {
  pageUrl.searchParams.delete('p');
  const routePath = pagesRoute ? `/${pagesRoute.replace(/^\/+/, '')}` : '/';
  const query = pageUrl.searchParams.toString();
  window.history.replaceState(null, '', `${basePath}${routePath}${query ? `?${query}` : ''}${pageUrl.hash}`);
}

import { mountHeader } from '../components/header.js';
import { mountFooter } from '../components/footer.js';
import { mountCommandPalette } from '../components/command-palette.js';
import { createSpotlightTour } from '../components/spotlight-tour.js';
import { renderScannerPage, queueScannerSample } from '../pages/scanner.js';
import { renderHistoryPage } from '../pages/history.js';
import { renderModelPage } from '../pages/model.js';
import { createGuideRenderer } from '../pages/guide.js';
import { renderNotFoundPage } from '../pages/not-found.js';
import { getConfig } from './api.js';
import { initRouter, navigate } from './router.js';
import { clearHistory, getHistory } from './storage.js';
import { initTheme, toggleTheme } from './theme.js';
import { showToast } from './toast.js';

async function bootstrap() {
  initTheme();

  const headerRoot = document.getElementById('header-root');
  const pageRoot = document.getElementById('page-root');
  const footerRoot = document.getElementById('footer-root');
  const paletteRoot = document.getElementById('palette-root');
  const tourRoot = document.getElementById('tour-root');

  let defaultSample = 'Claim your free prize now! Call 0800-555-0199 to collect your reward.';

  const tour = createSpotlightTour(tourRoot, {
    onFinishAction: async () => {
      queueScannerSample(defaultSample);
      await navigate('/');
    },
  });

  const palette = mountCommandPalette(paletteRoot, {
    getCommands: () => [
      {
        title: 'Scanner',
        description: 'Check a message for spam locally',
        group: 'Page',
        keywords: 'home check sms classify',
        action: () => navigate('/'),
      },
      {
        title: 'Scan History',
        description: `Browse ${getHistory().length} saved local scans`,
        group: 'Page',
        keywords: 'logs export csv filter',
        action: () => navigate('/history'),
      },
      {
        title: 'Model Insights',
        description: 'Metrics, confusion matrix & top keyword weights',
        group: 'Page',
        keywords: 'accuracy precision recall f1 tfidf',
        action: () => navigate('/model'),
      },
      {
        title: 'Guide & API',
        description: 'How SpamShield works & endpoint documentation',
        group: 'Page',
        keywords: 'help docs api endpoints shortcuts',
        action: () => navigate('/guide'),
      },
      {
        title: 'Start Spotlight Tour',
        description: 'Replay the interactive walkthrough across pages',
        group: 'Action',
        keywords: 'onboarding walkthrough help guide replay',
        action: () => tour.start(),
      },
      {
        title: 'Try sample spam message',
        description: 'Load and classify a sample message on Scanner',
        group: 'Action',
        keywords: 'demo test example prize',
        action: async () => {
          queueScannerSample(defaultSample);
          await navigate('/');
        },
      },
      {
        title: 'Toggle Light / Dark theme',
        description: 'Switch between light and dark appearance',
        group: 'Action',
        keywords: 'theme mode dark light appearance',
        action: () => toggleTheme(),
      },
      {
        title: 'Clear scan history',
        description: 'Delete saved local scans from this browser',
        group: 'Action',
        keywords: 'reset wipe delete storage',
        action: () => {
          if (getHistory().length === 0) {
            showToast('Scan history is already empty.');
            return;
          }
          if (window.confirm('Remove all saved scan history?')) {
            clearHistory();
            showToast('Scan history cleared.');
          }
        },
      },
    ],
  });

  const header = mountHeader(headerRoot, {
    onOpenPalette: () => palette.open(),
    onStartTour: () => {
      if (import.meta.env.BASE_URL === '/') tour.start();
    },
  });
  if (import.meta.env.BASE_URL !== '/') {
    headerRoot.querySelectorAll('[data-start-tour]').forEach((button) => button.remove());
  }

  const footer = mountFooter(footerRoot);

  const routes = [
    {
      path: '/',
      title: 'SpamShield — Message Spam Scanner',
      render: renderScannerPage,
    },
    {
      path: '/history',
      title: 'Scan History — SpamShield',
      render: renderHistoryPage,
    },
    {
      path: '/model',
      title: 'Model Insights — SpamShield',
      render: renderModelPage,
    },
    {
      path: '/guide',
      title: 'Guide & API — SpamShield',
      render: createGuideRenderer({ onStartTour: () => tour.start() }),
    },
  ];

  await initRouter({
    container: pageRoot,
    routes,
    notFound: {
      title: 'Not Found — SpamShield',
      render: renderNotFoundPage,
    },
  });

  try {
    const cfg = await getConfig();
    if (cfg.name) header.setBrandName(cfg.name);
    if (cfg.metrics) footer.setStatus(`Local model · ${cfg.metrics}`);
    if (cfg.quickSamples?.[0]?.text) {
      defaultSample = cfg.quickSamples[0].text;
    } else if (cfg.sample?.[0]) {
      defaultSample = cfg.sample[0];
    }
  } catch {
    footer.setStatus(import.meta.env.BASE_URL !== '/'
      ? 'Static Pages preview · API not connected'
      : 'Local model offline');
  }

  if (import.meta.env.BASE_URL === '/') tour.maybeAutoStart();
}

bootstrap();
