/** How long after a key the person is still writing. */
const TYPING_MS = 3000;

let lastKeyAt = 0;
window.addEventListener('keydown', () => (lastKeyAt = Date.now()), true);

/**
 * Whether a terminal may take the keyboard by itself: never while the person writes elsewhere, nor
 * from a text begun in a field, the code editor or an open window.
 */
export function mayTakeFocus(terminal: HTMLElement | null): boolean {
  const active = document.activeElement;
  if (!terminal || terminal.contains(active)) return false;
  if (Date.now() - lastKeyAt < TYPING_MS) return false;
  const dialog = document.querySelector('[role="dialog"], dialog[open]');
  if (dialog && !dialog.contains(terminal)) return false;
  if (!active || active.closest('.xterm')) return true;
  if (active.closest('.monaco-editor, select, [contenteditable="true"]')) return false;
  const field = active as Partial<HTMLInputElement>;
  return !(active.matches('input, textarea') && field.value);
}
