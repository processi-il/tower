// Gestione focus, inert e trappola tastiera per dialoghi modali (WCAG 2.1.2, 2.4.3)

const dialogStates = new WeakMap();

const FOCUSABLE_SELECTOR =
  'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

export function openDialogFocus(dialogEl, focusTarget = null) {
  if (!dialogEl) return;
  const prevFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;

  const shell = document.getElementById('game-shell');
  const inertSiblings = [];
  if (shell) {
    for (const child of shell.children) {
      if (child !== dialogEl && child.id !== 'toast-banner' && !child.inert) {
        child.inert = true;
        inertSiblings.push(child);
      }
    }
  }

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
  dialogStates.set(dialogEl, { prevFocus, inertSiblings, onKeyDown });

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
  const state = dialogStates.get(dialogEl);
  if (!state) return;
  dialogEl.removeEventListener('keydown', state.onKeyDown);
  for (const child of state.inertSiblings) {
    child.inert = false;
  }
  dialogStates.delete(dialogEl);
  if (state.prevFocus && state.prevFocus.isConnected) {
    requestAnimationFrame(() => state.prevFocus.focus({ preventScroll: true }));
  }
}
