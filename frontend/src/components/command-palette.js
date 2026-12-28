import paletteHtml from './command-palette.html?raw';

export function mountCommandPalette(root, { getCommands }) {
  root.innerHTML = paletteHtml;

  const backdrop = root.querySelector('[data-palette-backdrop]');
  const dialog = root.querySelector('.palette-dialog');
  const input = root.querySelector('[data-palette-input]');
  const list = root.querySelector('[data-palette-list]');
  const emptyEl = root.querySelector('[data-palette-empty]');

  let filtered = [];
  let selectedIndex = 0;
  let lastFocus = null;

  const close = () => {
    if (!backdrop || backdrop.hidden) return;
    backdrop.hidden = true;
    input.value = '';
    if (lastFocus && typeof lastFocus.focus === 'function') {
      lastFocus.focus();
    }
    lastFocus = null;
  };

  const runSelected = (index) => {
    const item = filtered[index];
    if (!item) return;
    close();
    item.action();
  };

  const renderList = () => {
    const query = input.value.trim().toLowerCase();
    const all = getCommands();
    filtered = query
      ? all.filter((cmd) => {
          const hay = `${cmd.title} ${cmd.description} ${cmd.group} ${cmd.keywords || ''}`.toLowerCase();
          return hay.includes(query);
        })
      : all;

    selectedIndex = Math.min(selectedIndex, Math.max(0, filtered.length - 1));
    list.replaceChildren();

    if (filtered.length === 0) {
      emptyEl.hidden = false;
      return;
    }

    emptyEl.hidden = true;
    filtered.forEach((cmd, idx) => {
      const li = document.createElement('li');
      li.setAttribute('role', 'option');
      li.setAttribute('aria-selected', String(idx === selectedIndex));

      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'palette-item';
      if (idx === selectedIndex) btn.classList.add('is-selected');

      const main = document.createElement('span');
      main.className = 'palette-item-main';

      const title = document.createElement('span');
      title.className = 'palette-item-title';
      title.textContent = cmd.title;

      const desc = document.createElement('span');
      desc.className = 'palette-item-desc';
      desc.textContent = cmd.description;

      main.append(title, desc);

      const group = document.createElement('span');
      group.className = 'palette-item-group';
      group.textContent = cmd.group;

      btn.append(main, group);
      btn.addEventListener('mouseenter', () => {
        selectedIndex = idx;
        renderHighlight();
      });
      btn.addEventListener('click', () => runSelected(idx));

      li.append(btn);
      list.append(li);
    });
  };

  const renderHighlight = () => {
    list.querySelectorAll('.palette-item').forEach((btn, idx) => {
      const active = idx === selectedIndex;
      btn.classList.toggle('is-selected', active);
      btn.parentElement?.setAttribute('aria-selected', String(active));
      if (active) {
        btn.scrollIntoView({ block: 'nearest' });
      }
    });
  };

  const open = () => {
    if (!backdrop) return;
    lastFocus = document.activeElement;
    backdrop.hidden = false;
    input.value = '';
    selectedIndex = 0;
    renderList();
    window.requestAnimationFrame(() => input.focus());
  };

  input.addEventListener('input', () => {
    selectedIndex = 0;
    renderList();
  });

  input.addEventListener('keydown', (event) => {
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      if (filtered.length > 0) {
        selectedIndex = (selectedIndex + 1) % filtered.length;
        renderHighlight();
      }
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      if (filtered.length > 0) {
        selectedIndex = (selectedIndex - 1 + filtered.length) % filtered.length;
        renderHighlight();
      }
    } else if (event.key === 'Enter') {
      event.preventDefault();
      runSelected(selectedIndex);
    } else if (event.key === 'Escape') {
      event.preventDefault();
      close();
    }
  });

  backdrop.addEventListener('click', (event) => {
    if (event.target === backdrop) close();
  });

  document.addEventListener('keydown', (event) => {
    if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k') {
      event.preventDefault();
      if (backdrop.hidden) open();
      else close();
    } else if (event.key === 'Escape' && !backdrop.hidden) {
      close();
    } else if (event.key === 'Tab' && !backdrop.hidden && dialog) {
      const focusable = Array.from(
        dialog.querySelectorAll('input:not([disabled]), button:not([disabled])')
      ).filter((el) => el.offsetParent !== null);
      if (!focusable.length) return;
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    }
  });

  return { open, close, isOpen: () => !backdrop.hidden };
}
