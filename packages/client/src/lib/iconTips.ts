/**
 * One tooltip for every icon button (ADR-0090): its name and what it does, in the language of the
 * page. It reads the `aria-label` and the `title` the button already has, both translated, so a
 * new icon gets its tooltip without any code. Buttons with a text keep the browser's own.
 */
const DELAY_MS = 350;
const GAP = 8;

let tip: HTMLElement | undefined;
let shown: { button: HTMLElement; title: string | null } | undefined;
let timer: ReturnType<typeof setTimeout> | undefined;

/** The icon button under the pointer or the focus: nothing to read in it but a drawing or a sign. */
function iconButton(target: EventTarget | null): HTMLElement | undefined {
  const button =
    target instanceof Element ? target.closest<HTMLElement>('button, a[href]') : undefined;
  if (!button || /[\p{L}\p{N}]/u.test(button.textContent ?? '')) return undefined;
  return button.ariaLabel || button.title ? button : undefined;
}

function hide(): void {
  clearTimeout(timer);
  if (!shown) return;
  const { button, title } = shown;
  shown = undefined;
  // Given back, unless the page wrote a new one meanwhile.
  if (title !== null && !button.hasAttribute('title')) button.setAttribute('title', title);
  tip?.hidePopover();
}

function show(button: HTMLElement): void {
  if (!button.isConnected) return;
  hide();
  const title = button.getAttribute('title');
  const name = button.ariaLabel || title || '';
  if (!tip) {
    tip = document.createElement('div');
    tip.className = 'icon-tip';
    tip.setAttribute('role', 'tooltip');
    tip.dataset.testid = 'icon-tip';
    // The top layer: a tooltip shows above the dialogs too.
    tip.popover = 'manual';
    document.body.append(tip);
  }
  tip.replaceChildren();
  if (!title || !title.startsWith(name)) {
    const strong = document.createElement('strong');
    strong.textContent = name;
    tip.append(strong);
  }
  if (title) {
    const text = document.createElement('span');
    text.textContent = title;
    tip.append(text);
  }
  // Without its title for a moment, else the browser shows a second tooltip. The name stays.
  if (title !== null && button.ariaLabel) button.removeAttribute('title');
  shown = { button, title };
  tip.showPopover();
  const at = button.getBoundingClientRect();
  const size = tip.getBoundingClientRect();
  const left = at.left + at.width / 2 - size.width / 2;
  const below = at.bottom + GAP;
  tip.style.left = `${Math.max(GAP, Math.min(left, innerWidth - size.width - GAP))}px`;
  tip.style.top = `${below + size.height > innerHeight ? Math.max(GAP, at.top - GAP - size.height) : below}px`;
}

export function startIconTips(): void {
  // A browser without popovers keeps its own tooltips.
  if (!('popover' in HTMLElement.prototype)) return;
  document.addEventListener('pointerover', (e) => {
    if (e.pointerType === 'touch') return;
    const button = iconButton(e.target);
    if (button && button === shown?.button) return;
    hide();
    if (button) timer = setTimeout(() => show(button), DELAY_MS);
  });
  document.documentElement.addEventListener('pointerleave', hide);
  document.addEventListener('focusin', (e) => {
    const button = iconButton(e.target);
    if (button?.matches(':focus-visible')) show(button);
  });
  document.addEventListener('focusout', hide);
  // Before the click acts: the button may change its title or go away.
  document.addEventListener('pointerdown', hide, true);
  document.addEventListener('keydown', hide, true);
  document.addEventListener('scroll', hide, true);
  window.addEventListener('blur', hide);
}
