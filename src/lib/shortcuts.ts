/** Shortcuts are off while typing in a field or while a dialog or sheet is open. */
export function shortcutsBlocked(target: EventTarget | null): boolean {
  if (document.querySelector('[aria-modal="true"], [role="dialog"], dialog[open]')) return true
  return target instanceof Element && target.closest('input, textarea, select, [contenteditable]:not([contenteditable="false"])') !== null
}

/** Space/Enter on these keeps its native meaning (press the button, follow the link). */
export const ACTIVATES = 'button, a[href], summary, [role="button"]'
