import scannerHtml from './scanner.html?raw';
import { getConfig, predictBatch, predictMessage } from '../js/api.js';
import { addHistoryEntry, getHistory } from '../js/storage.js';
import { showToast } from '../js/toast.js';

let pendingSample = null;

export function queueScannerSample(text, { saveToHistory = true, toast = 'Sample message scanned — explore your result or check History.' } = {}) {
  pendingSample = { text, saveToHistory, toast };
}

function formatTime(iso) {
  try {
    return new Date(iso).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  } catch {
    return '';
  }
}

function createBadge(label, text) {
  const span = document.createElement('span');
  span.className = `badge badge-${label === 'spam' ? 'spam' : label === 'ham' ? 'ham' : 'unknown'}`;
  span.textContent = text || label;
  return span;
}

export async function renderScannerPage(container) {
  container.innerHTML = scannerHtml;

  const titleEl = container.querySelector('[data-scanner-title]');
  const subtitleEl = container.querySelector('[data-scanner-subtitle]');
  const form = container.querySelector('[data-scanner-form]');
  const input = container.querySelector('[data-message-input]');
  const inputLabel = container.querySelector('[data-input-label]');
  const charCount = container.querySelector('[data-char-count]');
  const modeButtons = Array.from(container.querySelectorAll('[data-mode]'));
  const submitBtn = container.querySelector('[data-submit-btn]');
  const clearBtn = container.querySelector('[data-clear-btn]');
  const sampleStrip = container.querySelector('[data-sample-strip]');

  const output = container.querySelector('[data-result-output]');
  const verdictPill = container.querySelector('[data-verdict-pill]');
  const verdictPillText = container.querySelector('[data-verdict-pill-text]');
  const kpis = container.querySelector('[data-result-kpis]');
  const kpiConfidence = container.querySelector('[data-kpi-confidence]');
  const kpiFeatures = container.querySelector('[data-kpi-features]');
  const kpiRisk = container.querySelector('[data-kpi-risk]');
  const meter = container.querySelector('[data-result-meter]');
  const spamProbEl = container.querySelector('[data-spam-prob]');
  const hamProbEl = container.querySelector('[data-ham-prob]');
  const spamBar = container.querySelector('[data-spam-bar]');
  const hamBar = container.querySelector('[data-ham-bar]');
  const notesEl = container.querySelector('[data-result-notes]');
  const signalBox = container.querySelector('[data-signal-box]');
  const signalChips = container.querySelector('[data-signal-chips]');
  const batchResults = container.querySelector('[data-batch-results]');
  const metricSummary = container.querySelector('[data-metric-summary]');
  const sourceCaption = container.querySelector('[data-source-caption]');

  const setVerdictPill = (kind, text) => {
    verdictPill.classList.remove('is-idle', 'is-spam', 'is-ham', 'is-unknown');
    verdictPill.classList.add(`is-${kind}`);
    verdictPillText.textContent = text;
  };

  const recentPanel = container.querySelector('[data-recent-panel]');
  const recentList = container.querySelector('[data-recent-list]');

  let mode = 'single';

  const setMode = (nextMode) => {
    mode = nextMode === 'batch' ? 'batch' : 'single';
    modeButtons.forEach((btn) =>
      btn.classList.toggle('is-active', btn.getAttribute('data-mode') === mode)
    );
    if (mode === 'batch') {
      inputLabel.textContent = 'Messages (one per line, up to 50)';
      input.placeholder =
        'Paste one SMS message per line...\nExample: Claim your free prize now!\nExample: See you at 6pm.';
      input.removeAttribute('maxlength');
      submitBtn.textContent = 'Check batch';
    } else {
      inputLabel.textContent = 'Message';
      input.placeholder = 'Paste a suspicious text or ordinary message here...';
      input.setAttribute('maxlength', '12000');
      submitBtn.textContent = 'Check message';
    }
    updateCharCount();
  };

  const updateCharCount = () => {
    if (mode === 'batch') {
      const lines = input.value
        .split(/\r?\n/)
        .map((l) => l.trim())
        .filter(Boolean).length;
      charCount.textContent = `${lines} / 50 lines`;
      return;
    }
    const len = input.value.length;
    charCount.textContent = `${len.toLocaleString()} / 12,000`;
  };

  modeButtons.forEach((btn) => {
    btn.addEventListener('click', () => {
      setMode(btn.getAttribute('data-mode'));
      input.focus();
    });
  });

  const renderRecent = (items = getHistory()) => {
    if (!items.length) {
      recentPanel.hidden = true;
      return;
    }
    recentPanel.hidden = false;
    recentList.replaceChildren();
    items.slice(0, 4).forEach((item) => {
      const row = document.createElement('div');
      row.className = 'recent-row';

      const text = document.createElement('div');
      text.className = 'recent-row-text';
      text.textContent = item.message;

      const meta = document.createElement('div');
      meta.className = 'recent-row-meta';
      meta.append(
        createBadge(item.label, item.label === 'unknown' ? 'Unknown' : item.label)
      );

      const time = document.createElement('span');
      time.textContent = formatTime(item.timestamp);
      meta.append(time);

      row.append(text, meta);
      recentList.append(row);
    });
  };

  const renderResult = (data) => {
    batchResults.hidden = true;
    const label = data.label || 'unknown';
    output.classList.remove('is-spam', 'is-ham', 'is-unknown');
    output.classList.add(`is-${label}`);
    output.textContent =
      label === 'spam'
        ? 'Likely Spam'
        : label === 'ham'
          ? 'Looks Safe (Ham)'
          : data.result;

    setVerdictPill(
      label,
      label === 'spam' ? 'SPAM' : label === 'ham' ? 'SAFE' : 'REVIEW'
    );

    kpis.hidden = false;
    kpiConfidence.textContent =
      typeof data.confidence === 'number' ? `${Math.round(data.confidence * 100)}%` : 'N/A';
    kpiFeatures.textContent = String(data.matchedTerms ?? 0);
    const spamScore = data.probabilities?.spam ?? 0;
    kpiRisk.textContent =
      label === 'unknown'
        ? 'Manual'
        : spamScore >= 0.85
          ? 'High'
          : spamScore >= 0.5
            ? 'Elevated'
            : 'Low';

    if (data.confidence !== null && data.probabilities) {
      const spamPct = Math.round((data.probabilities.spam || 0) * 100);
      const hamPct = Math.max(0, 100 - spamPct);
      meter.hidden = false;
      spamProbEl.textContent = `${spamPct}%`;
      hamProbEl.textContent = `${hamPct}%`;
      spamBar.style.width = `${spamPct}%`;
      hamBar.style.width = `${hamPct}%`;
    } else {
      meter.hidden = true;
    }

    notesEl.replaceChildren();
    (data.notes || []).forEach((note) => {
      const p = document.createElement('p');
      p.textContent = note;
      notesEl.append(p);
    });

    const signals = data.signals || [];
    if (signals.length > 0) {
      signalBox.hidden = false;
      signalChips.replaceChildren();
      signals.forEach((sig) => {
        const chip = document.createElement('span');
        chip.className = `signal-chip is-${sig.direction}`;
        chip.textContent = sig.term;

        const dir = document.createElement('small');
        const weight = typeof sig.contribution === 'number' ? sig.contribution.toFixed(2) : '';
        dir.textContent = weight ? `${sig.direction} · ${weight}` : sig.direction;
        chip.append(dir);

        signalChips.append(chip);
      });
    } else {
      signalBox.hidden = true;
    }
  };

  const renderBatchResults = (data) => {
    meter.hidden = true;
    kpis.hidden = true;
    signalBox.hidden = true;
    const hasSpam = data.counts.spam > 0;
    setVerdictPill(hasSpam ? 'spam' : 'ham', hasSpam ? `${data.counts.spam} FLAGGED` : 'ALL SAFE');
    output.classList.remove('is-spam', 'is-ham', 'is-unknown');
    output.classList.add(hasSpam ? 'is-spam' : 'is-ham');
    output.textContent = `Scanned ${data.total} ${data.total === 1 ? 'message' : 'messages'}`;

    notesEl.replaceChildren();
    const summary = document.createElement('p');
    summary.textContent = `${data.counts.spam} spam · ${data.counts.ham} ham · ${data.counts.unknown} unknown`;
    notesEl.append(summary);

    batchResults.replaceChildren();
    batchResults.hidden = false;
    data.results.forEach((item) => {
      const row = document.createElement('div');
      row.className = 'batch-row';

      const msg = document.createElement('span');
      msg.className = 'batch-row-text';
      msg.textContent = item.message;

      const meta = document.createElement('span');
      meta.className = 'batch-row-meta';
      meta.append(createBadge(item.label, item.label === 'unknown' ? 'Unknown' : item.label));

      if (typeof item.probabilities?.spam === 'number' && item.label !== 'unknown') {
        const pct = document.createElement('small');
        pct.textContent = `${Math.round(item.probabilities.spam * 100)}%`;
        meta.append(pct);
      }

      row.append(msg, meta);
      batchResults.append(row);
    });
  };

  const runScan = async ({ saveToHistory = true } = {}) => {
    if (mode === 'batch') {
      const lines = input.value
        .split(/\r?\n/)
        .map((l) => l.trim())
        .filter(Boolean);
      if (!lines.length) {
        output.classList.remove('is-spam', 'is-ham');
        output.classList.add('is-unknown');
        output.textContent = 'Enter at least one line';
        input.focus();
        return;
      }
      if (lines.length > 50) {
        output.classList.remove('is-spam', 'is-ham');
        output.classList.add('is-unknown');
        output.textContent = 'Limit is 50 messages per batch';
        return;
      }

      submitBtn.disabled = true;
      submitBtn.textContent = 'Scanning...';
      try {
        const data = await predictBatch(lines);
        renderBatchResults(data);
        if (saveToHistory) {
          let latest = [];
          data.results.forEach((item) => {
            latest = addHistoryEntry({
              message: item.message,
              result: item.result,
              label: item.label,
              confidence: item.confidence,
              spamProb: item.probabilities?.spam ?? 0,
              matchedTerms: item.matchedTerms ?? 0,
            });
          });
          renderRecent(latest);
        }
      } catch (err) {
        output.classList.remove('is-spam', 'is-ham');
        output.classList.add('is-unknown');
        output.textContent = err.message || 'Unable to scan batch.';
        batchResults.hidden = true;
      } finally {
        submitBtn.disabled = false;
        submitBtn.textContent = 'Check batch';
      }
      return;
    }

    const text = input.value.trim();
    if (!text) {
      output.classList.remove('is-spam', 'is-ham');
      output.classList.add('is-unknown');
      output.textContent = 'Enter a message first';
      input.focus();
      return;
    }

    submitBtn.disabled = true;
    submitBtn.textContent = 'Scanning...';

    try {
      const data = await predictMessage(text);
      renderResult(data);
      if (saveToHistory) {
        const updated = addHistoryEntry({
          message: text,
          result: data.result,
          label: data.label,
          confidence: data.confidence,
          spamProb: data.probabilities?.spam ?? 0,
          matchedTerms: data.matchedTerms ?? 0,
        });
        renderRecent(updated);
      }
    } catch (err) {
      output.classList.remove('is-spam', 'is-ham');
      output.classList.add('is-unknown');
      output.textContent = err.message || 'Unable to check message.';
      meter.hidden = true;
      signalBox.hidden = true;
      notesEl.replaceChildren();
    } finally {
      submitBtn.disabled = false;
      submitBtn.textContent = mode === 'batch' ? 'Check batch' : 'Check message';
    }
  };

  form.addEventListener('submit', (event) => {
    event.preventDefault();
    runScan();
  });

  input.addEventListener('input', updateCharCount);
  input.addEventListener('keydown', (event) => {
    if ((event.ctrlKey || event.metaKey) && event.key === 'Enter') {
      event.preventDefault();
      runScan();
    }
  });

  clearBtn.addEventListener('click', () => {
    input.value = '';
    updateCharCount();
    setVerdictPill('idle', 'IDLE');
    output.classList.remove('is-spam', 'is-ham', 'is-unknown');
    output.textContent = 'Ready for input';
    kpis.hidden = true;
    meter.hidden = true;
    signalBox.hidden = true;
    batchResults.hidden = true;
    notesEl.replaceChildren();
    const p = document.createElement('p');
    p.textContent = 'Submit a message to inspect confidence scores, risk level, and matching vocabulary signals.';
    notesEl.append(p);
    input.focus();
  });

  const onHistoryChange = (event) => renderRecent(event.detail);
  window.addEventListener('spamshield:history-change', onHistoryChange);

  renderRecent();

  try {
    const cfg = await getConfig();
    if (cfg.title) titleEl.textContent = cfg.title;
    if (cfg.subtitle) subtitleEl.textContent = cfg.subtitle;
    if (cfg.metrics) metricSummary.textContent = cfg.metrics;
    if (cfg.source) sourceCaption.textContent = cfg.source;

    const samples = Array.isArray(cfg.quickSamples) ? cfg.quickSamples : [];
    samples.forEach((sample) => {
      const chip = document.createElement('button');
      chip.type = 'button';
      chip.className = 'sample-chip';
      chip.textContent = sample.label;
      chip.addEventListener('click', () => {
        if (mode === 'batch') {
          input.value = input.value.trim() ? `${input.value.trim()}\n${sample.text}` : sample.text;
        } else {
          input.value = sample.text;
        }
        updateCharCount();
        input.focus();
      });
      sampleStrip.append(chip);
    });

    if (pendingSample) {
      const { text, saveToHistory, toast } = pendingSample;
      pendingSample = null;
      input.value = text;
      updateCharCount();
      await runScan({ saveToHistory });
      if (toast) showToast(toast);
    } else if (cfg.sample?.[0]) {
      input.value = cfg.sample[0];
      updateCharCount();
    }
  } catch (err) {
    metricSummary.textContent = 'Metrics unavailable';
    if (import.meta.env.BASE_URL !== '/') {
      subtitleEl.textContent = 'Live interface preview. Message classification needs the FastAPI backend, which GitHub Pages cannot run.';
      submitBtn.disabled = true;
      showToast('Static Pages preview loaded. The classifier API is not connected.');
    } else {
      showToast(err.message || 'Could not load backend config.');
    }
  }

  return () => {
    window.removeEventListener('spamshield:history-change', onHistoryChange);
  };
}
