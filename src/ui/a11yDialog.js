// Gestione focus, inert e trappola tastiera con stack di dialoghi modali (WCAG 2.1.2, 2.4.3)

const dialogStack = [];

const FOCUSABLE_SELECTOR =
  'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

function syncInertLayers() {
  const shell = document.getElementById('game-shell');
  if (!shell) return;
  const topEl = dialogStack.length > 0 ? dialogStack[dialogStack.length - 1].dialogEl : null;
  for (const child of shell.children) {
    if (child.id === 'toast-banner') continue;
    child.inert = topEl ? child !== topEl : false;
  }
}

export function openDialogFocus(dialogEl, focusTarget = null) {
  if (!dialogEl) return;
  const existingIdx = dialogStack.findIndex((d) => d.dialogEl === dialogEl);
  if (existingIdx !== -1) {
    const old = dialogStack.splice(existingIdx, 1)[0];
    dialogEl.removeEventListener('keydown', old.onKeyDown);
  }

  const prevFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;

  const onKeyDown = (e) => {
    if (e.key !== 'Tab') return;
    const focusables = Array.from(dialogEl.querySelectorAll(FOCUSABLE_SELECTOR)).filter(
      (el) => el.offsetParent !== null || el === document.activeElement
    );
    if (focusables.length === 0) {
      e.preventDefault();
      dialogEl.focus();
      return;
    }
    const first = focusables[0];
    const last = focusables[focusables.length - 1];
    if (e.shiftKey) {
      if (document.activeElement === first || !dialogEl.contains(document.activeElement)) {
        e.preventDefault();
        last.focus();
      }
    } else if (document.activeElement === last || !dialogEl.contains(document.activeElement)) {
      e.preventDefault();
      first.focus();
    }
  };

  dialogEl.addEventListener('keydown', onKeyDown);
  dialogStack.push({ dialogEl, prevFocus, onKeyDown });
  syncInertLayers();

  requestAnimationFrame(() => {
    const target =
      focusTarget ||
      dialogEl.querySelector('h1, h2, h3') ||
      dialogEl.querySelector(FOCUSABLE_SELECTOR) ||
      dialogEl;
    if (target) {
      if (!target.hasAttribute('tabindex') && !target.matches(FOCUSABLE_SELECTOR)) {
        target.setAttribute('tabindex', '-1');
      }
      target.focus({ preventScroll: true });
    }
  });
}

export function closeDialogFocus(dialogEl) {
  if (!dialogEl) return;
  const idx = dialogStack.findIndex((d) => d.dialogEl === dialogEl);
  if (idx === -1) return;
  const entry = dialogStack.splice(idx, 1)[0];
  dialogEl.removeEventListener('keydown', entry.onKeyDown);
  syncInertLayers();
  if (entry.prevFocus && entry.prevFocus.isConnected) {
    requestAnimationFrame(() => entry.prevFocus.focus({ preventScroll: true }));
  }
}

export function resetDialogStack() {
  while (dialogStack.length > 0) {
    const entry = dialogStack.pop();
    if (entry?.dialogEl && entry.onKeyDown) {
      entry.dialogEl.removeEventListener('keydown', entry.onKeyDown);
    }
  }
  const shell = document.getElementById('game-shell');
  if (shell) {
    for (const child of shell.children) {
      child.inert = false;
    }
  }
  const canvas = document.getElementById('game-canvas');
  if (canvas) {
    if (!canvas.hasAttribute('tabindex')) canvas.setAttribute('tabindex', '-1');
    canvas.focus({ preventScroll: true });
  }
}

export function getDialogStackIds() {
  return dialogStack.map((d) => d.dialogEl?.id || '(senza id)');
}
