import guideHtml from './guide.html?raw';
import { getInsights } from '../js/api.js';

export function createGuideRenderer({ onStartTour }) {
  return async function renderGuidePage(container) {
    container.innerHTML = guideHtml;
    container.querySelector('[data-start-tour]')?.addEventListener('click', () => {
      onStartTour?.();
    });

    const vocabNote = container.querySelector('[data-guide-vocab]');
    if (!vocabNote) return;

    try {
      const data = await getInsights();
      const total = data.vocabularySize?.toLocaleString();
      const words = data.wordVocabularySize?.toLocaleString();
      if (total && words) {
        vocabNote.textContent = `Incoming SMS text is converted into ${total} combined word (1–2) and character (3–5) TF-IDF features (${words} word n-grams).`;
      }
    } catch {
      /* keep static fallback copy if backend is unreachable */
    }
  };
}
