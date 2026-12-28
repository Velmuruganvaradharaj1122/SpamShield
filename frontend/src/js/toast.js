let hideTimer = null;
let toastEl = null;

export function showToast(message, duration = 2600) {
  if (!toastEl) {
    toastEl = document.createElement('div');
    toastEl.className = 'toast';
    toastEl.setAttribute('role', 'status');
    toastEl.setAttribute('aria-live', 'polite');
    document.body.append(toastEl);
  }

  toastEl.textContent = message;
  toastEl.hidden = false;

  if (hideTimer) window.clearTimeout(hideTimer);
  hideTimer = window.setTimeout(() => {
    toastEl.hidden = true;
  }, duration);
}
