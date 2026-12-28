import modelHtml from './model.html?raw';
import { getInsights } from '../js/api.js';
import { showToast } from '../js/toast.js';

function pct(value) {
  return `${(Number(value || 0) * 100).toFixed(2)}%`;
}

function renderTermBars(target, terms, kind) {
  target.replaceChildren();
  if (!Array.isArray(terms) || terms.length === 0) return;

  const maxWeight = Math.max(...terms.map((t) => t.weight), 0.001);
  terms.slice(0, 12).forEach((item) => {
    const row = document.createElement('div');
    row.className = 'term-bar-row';

    const word = document.createElement('span');
    word.className = 'term-bar-word';
    word.textContent = item.term;

    const track = document.createElement('div');
    track.className = 'term-bar-track';

    const fill = document.createElement('div');
    fill.className = `term-bar-fill is-${kind}`;
    fill.style.width = `${Math.max(4, Math.round((item.weight / maxWeight) * 100))}%`;
    track.append(fill);

    const weight = document.createElement('span');
    weight.className = 'term-bar-weight';
    weight.textContent = item.weight.toFixed(2);

    row.append(word, track, weight);
    target.append(row);
  });
}

export async function renderModelPage(container) {
  container.innerHTML = modelHtml;

  try {
    const data = await getInsights();
    const { metrics, confusionMatrix, classDistribution, split, topTerms } = data;

    container.querySelector('[data-m-accuracy]').textContent = pct(metrics.accuracy);
    container.querySelector('[data-m-precision]').textContent = pct(metrics.precision);
    container.querySelector('[data-m-recall]').textContent = pct(metrics.recall);
    container.querySelector('[data-m-f1]').textContent = pct(metrics.f1);

    container.querySelector('[data-bar-accuracy]').style.width = `${Math.round(metrics.accuracy * 100)}%`;
    container.querySelector('[data-bar-precision]').style.width = `${Math.round(metrics.precision * 100)}%`;
    container.querySelector('[data-bar-recall]').style.width = `${Math.round(metrics.recall * 100)}%`;
    container.querySelector('[data-bar-f1]').style.width = `${Math.round(metrics.f1 * 100)}%`;

    const { trueHam, falseSpam, missedSpam, trueSpam } = confusionMatrix;
    const cmTotal = Math.max(1, trueHam + falseSpam + missedSpam + trueSpam);
    const share = (n) => `${((n / cmTotal) * 100).toFixed(1)}%`;

    container.querySelector('[data-note-accuracy]').textContent =
      `${(trueHam + trueSpam).toLocaleString()} / ${cmTotal.toLocaleString()} test texts correct`;
    container.querySelector('[data-note-precision]').textContent =
      `${trueSpam} / ${trueSpam + falseSpam} flagged texts truly spam`;
    container.querySelector('[data-note-recall]').textContent =
      `${trueSpam} / ${trueSpam + missedSpam} real spam caught`;
    container.querySelector('[data-note-f1]').textContent =
      `ROC-AUC ${typeof metrics.rocAuc === 'number' ? metrics.rocAuc.toFixed(4) : '—'}`;

    container.querySelector('[data-cm-tn]').textContent = String(trueHam);
    container.querySelector('[data-cm-fp]').textContent = String(falseSpam);
    container.querySelector('[data-cm-fn]').textContent = String(missedSpam);
    container.querySelector('[data-cm-tp]').textContent = String(trueSpam);
    container.querySelector('[data-cm-tn-pct]').textContent = share(trueHam);
    container.querySelector('[data-cm-fp-pct]').textContent = share(falseSpam);
    container.querySelector('[data-cm-fn-pct]').textContent = share(missedSpam);
    container.querySelector('[data-cm-tp-pct]').textContent = share(trueSpam);

    container.querySelector('[data-split-caption]').textContent =
      `Evaluated on ${split.testCount.toLocaleString()} held-out test messages (${split.trainCount.toLocaleString()} used for training).`;
    container.querySelector('[data-algorithm-caption]').textContent = data.algorithm;

    const hamCount = classDistribution.ham || 0;
    const spamCount = classDistribution.spam || 0;
    const total = Math.max(1, hamCount + spamCount);
    const hamPct = ((hamCount / total) * 100).toFixed(1);
    const spamPct = ((spamCount / total) * 100).toFixed(1);

    container.querySelector('[data-balance-ham]').style.width = `${hamPct}%`;
    container.querySelector('[data-balance-spam]').style.width = `${spamPct}%`;
    container.querySelector('[data-count-ham]').textContent = `${hamCount.toLocaleString()} (${hamPct}%)`;
    container.querySelector('[data-count-spam]').textContent = `${spamCount.toLocaleString()} (${spamPct}%)`;

    container.querySelector('[data-m-auc]').textContent =
      typeof metrics.rocAuc === 'number' ? metrics.rocAuc.toFixed(4) : '—';
    const wordSuffix = data.wordVocabularySize
      ? ` (${data.wordVocabularySize.toLocaleString()} word n-grams)`
      : '';
    container.querySelector('[data-vocab-size]').textContent =
      `${data.vocabularySize.toLocaleString()}${wordSuffix}`;
    container.querySelector('[data-split-ratio]').textContent = `${split.ratio} (${split.totalCount.toLocaleString()} total)`;
    container.querySelector('[data-split-seed]').textContent = String(split.seed);
    container.querySelector('[data-model-source]').textContent = data.source || '';

    renderTermBars(container.querySelector('[data-spam-terms]'), topTerms.spam, 'spam');
    renderTermBars(container.querySelector('[data-ham-terms]'), topTerms.ham, 'ham');

    const curve = Array.isArray(data.thresholdCurve) ? data.thresholdCurve : [];
    const slider = container.querySelector('[data-threshold-slider]');
    const updateThreshold = () => {
      if (!curve.length || !slider) return;
      const val = Number(slider.value);
      const point = curve.reduce((best, item) =>
        Math.abs(item.threshold - val) < Math.abs(best.threshold - val) ? item : best
      );
      container.querySelector('[data-threshold-value]').textContent = point.threshold.toFixed(2);
      container.querySelector('[data-th-acc]').textContent = pct(point.accuracy);
      container.querySelector('[data-th-prec]').textContent = pct(point.precision);
      container.querySelector('[data-th-rec]').textContent = pct(point.recall);
      container.querySelector('[data-th-f1]').textContent = pct(point.f1);
      container.querySelector('[data-th-fp]').textContent = String(point.falseSpam);
      container.querySelector('[data-th-fn]').textContent = String(point.missedSpam);
    };
    slider?.addEventListener('input', updateThreshold);
    updateThreshold();
  } catch (err) {
    showToast(err.message || 'Could not load model insights.');
  }
}
