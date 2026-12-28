import historyHtml from './history.html?raw';
import { navigate } from '../js/router.js';
import { clearHistory, getHistory, removeHistoryEntry } from '../js/storage.js';
import { showToast } from '../js/toast.js';
import { queueScannerSample } from './scanner.js';

function formatTimestamp(iso) {
  try {
    return new Date(iso).toLocaleString([], {
      dateStyle: 'medium',
      timeStyle: 'short',
    });
  } catch {
    return iso;
  }
}

function escapeCsvCell(value) {
  let str = String(value ?? '');
  // Neutralize spreadsheet formula injection
  if (/^[=+\-@\t\r]/.test(str)) {
    str = `'${str}`;
  }
  if (/[",\n\r]/.test(str)) {
    return `"${str.replaceAll('"', '""')}"`;
  }
  return str;
}

function exportCsv(items) {
  if (!items.length) {
    showToast('No history entries to export.');
    return;
  }
  const header = ['timestamp', 'label', 'confidence', 'spam_probability', 'matched_terms', 'message'];
  const rows = items.map((item) => [
    item.timestamp,
    item.label,
    item.confidence ?? '',
    item.spamProb ?? '',
    item.matchedTerms ?? 0,
    item.message,
  ]);
  const csv = [header, ...rows].map((row) => row.map(escapeCsvCell).join(',')).join('\r\n');
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = 'spamshield-history.csv';
  document.body.append(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
  showToast('Exported scan history to CSV.');
}

export async function renderHistoryPage(container) {
  container.innerHTML = historyHtml;

  const listEl = container.querySelector('[data-history-list]');
  const emptyEl = container.querySelector('[data-history-empty]');
  const emptyText = container.querySelector('[data-history-empty-text]');
  const searchInput = container.querySelector('[data-history-search]');
  const filterButtons = Array.from(container.querySelectorAll('[data-filter]'));
  const exportBtn = container.querySelector('[data-export-csv]');
  const clearBtn = container.querySelector('[data-clear-history]');

  let activeFilter = 'all';

  const draw = () => {
    const query = searchInput.value.trim().toLowerCase();
    const allItems = getHistory();
    const visible = allItems.filter((item) => {
      if (activeFilter !== 'all' && item.label !== activeFilter) return false;
      if (query && !String(item.message).toLowerCase().includes(query)) return false;
      return true;
    });

    exportBtn.disabled = allItems.length === 0;
    clearBtn.disabled = allItems.length === 0;

    // Update live summary cards
    const totalCount = allItems.length;
    const spamCount = allItems.filter((i) => i.label === 'spam').length;
    const hamCount = allItems.filter((i) => i.label === 'ham').length;
    const confItems = allItems.filter((i) => typeof i.confidence === 'number');
    const avgConf = confItems.length
      ? `${Math.round((confItems.reduce((s, i) => s + i.confidence, 0) / confItems.length) * 100)}%`
      : '—';
    container.querySelector('[data-sum-total]').textContent = String(totalCount);
    container.querySelector('[data-sum-spam]').textContent = String(spamCount);
    container.querySelector('[data-sum-ham]').textContent = String(hamCount);
    container.querySelector('[data-sum-spam-pct]').textContent = totalCount
      ? `${Math.round((spamCount / totalCount) * 100)}% of scans`
      : '0% of scans';
    container.querySelector('[data-sum-ham-pct]').textContent = totalCount
      ? `${Math.round((hamCount / totalCount) * 100)}% of scans`
      : '0% of scans';
    container.querySelector('[data-sum-conf]').textContent = avgConf;

    listEl.replaceChildren();
    if (visible.length === 0) {
      emptyEl.hidden = false;
      emptyText.textContent = allItems.length
        ? 'No saved scans match your current search or filter.'
        : 'Run a message check on the Scanner page and it will appear here automatically.';
      return;
    }

    emptyEl.hidden = true;
    visible.forEach((item) => {
      const card = document.createElement('article');
      const badgeKind = item.label === 'spam' ? 'spam' : item.label === 'ham' ? 'ham' : 'unknown';
      card.className = `history-item is-${badgeKind}`;

      const badge = document.createElement('span');
      badge.className = `badge badge-${badgeKind}`;
      badge.textContent = item.label === 'unknown' ? 'Unknown' : item.label;

      const body = document.createElement('div');
      body.className = 'history-item-body';

      const msg = document.createElement('p');
      msg.className = 'history-item-msg';
      msg.textContent = item.message;

      const sub = document.createElement('div');
      sub.className = 'history-item-sub';

      const time = document.createElement('span');
      time.textContent = formatTimestamp(item.timestamp);
      sub.append(time);

      if (typeof item.confidence === 'number') {
        const conf = document.createElement('span');
        conf.textContent = `Confidence ${Math.round(item.confidence * 100)}%`;
        sub.append(conf);
      }

      if (typeof item.spamProb === 'number' && item.label !== 'unknown') {
        const prob = document.createElement('span');
        prob.textContent = `${Math.round(item.spamProb * 100)}% spam score`;
        sub.append(prob);
      }

      const terms = document.createElement('span');
      terms.textContent = `${item.matchedTerms ?? 0} matched features`;
      sub.append(terms);

      body.append(msg, sub);

      const actions = document.createElement('div');
      actions.className = 'history-item-actions';

      const inspectBtn = document.createElement('button');
      inspectBtn.type = 'button';
      inspectBtn.className = 'btn btn-secondary btn-sm';
      inspectBtn.textContent = 'Inspect';
      inspectBtn.addEventListener('click', () => {
        queueScannerSample(item.message, {
          saveToHistory: false,
          toast: 'Loaded saved scan with live term signals.',
        });
        navigate('/');
      });

      const delBtn = document.createElement('button');
      delBtn.type = 'button';
      delBtn.className = 'btn btn-ghost btn-sm';
      delBtn.textContent = 'Remove';
      delBtn.addEventListener('click', () => {
        removeHistoryEntry(item.id);
        draw();
      });

      actions.append(inspectBtn, delBtn);
      card.append(badge, body, actions);
      listEl.append(card);
    });
  };

  searchInput.addEventListener('input', draw);

  filterButtons.forEach((btn) => {
    btn.addEventListener('click', () => {
      activeFilter = btn.getAttribute('data-filter') || 'all';
      filterButtons.forEach((b) => b.classList.toggle('is-active', b === btn));
      draw();
    });
  });

  exportBtn.addEventListener('click', () => exportCsv(getHistory()));

  clearBtn.addEventListener('click', () => {
    if (!getHistory().length) return;
    if (window.confirm('Clear all saved scan history from this browser?')) {
      clearHistory();
      draw();
      showToast('Scan history cleared.');
    }
  });

  const onHistoryChange = () => draw();
  window.addEventListener('spamshield:history-change', onHistoryChange);

  draw();

  return () => {
    window.removeEventListener('spamshield:history-change', onHistoryChange);
  };
}
