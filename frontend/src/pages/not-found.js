import notFoundHtml from './not-found.html?raw';

export async function renderNotFoundPage(container) {
  container.innerHTML = notFoundHtml;
}
