/**
 * App-wide tooltips. The native `title` bubble is slow, unstyled and clipped at the window edge in
 * the desktop shell (Tovu rejected it the same way: apps/admin/src/styles.css "InfoTip"), so one
 * delegated listener turns every `title` into a styled bubble drawn in the top layer (a manual
 * popover, so it also shows above open dialogs). The text always comes from the element's own
 * translated `title` / `aria-label`; no page needs to opt in.
 */
const delay = 350;
const gap = 8;

function textOf(element: Element) {
  const tooltip = element.getAttribute('data-tooltip') ?? element.getAttribute('title');
  if (tooltip) return tooltip;
  const ids = element.getAttribute('aria-labelledby')?.trim().split(/\s+/u);
  const labelled = ids?.map((id) => element.ownerDocument.getElementById(id)?.textContent?.trim()).filter(Boolean).join(' ');
  return labelled || element.getAttribute('aria-label') || '';
}

/** The nearest element that carries a tooltip. */
function owner(target: EventTarget | null) {
  if (!(target instanceof Element)) return null;
  const explicit = target.closest('[title]:not([title=""]), [data-tooltip]');
  if (explicit) return explicit;
  const button = target.closest('button:is([aria-label], [aria-labelledby]):has(svg, i[class^="ri-"])');
  return button && !button.textContent?.trim() ? button : null;
}

/** Moves `title` into `data-tooltip`, keeping the accessible name when the element has no text of its own. */
function adopt(element: Element) {
  const title = element.getAttribute('title');
  if (title === null) return;
  const named = element.hasAttribute('aria-label') || element.hasAttribute('aria-labelledby') || element.textContent?.trim();
  if (!named && title) element.setAttribute('aria-label', title);
  element.setAttribute('data-tooltip', title);
  element.removeAttribute('title');
}

function createBubble(doc: Document) {
  const bubble = doc.createElement('div');
  bubble.className = 'difm-tooltip';
  bubble.setAttribute('popover', 'manual');
  bubble.setAttribute('role', 'tooltip');
  doc.body.append(bubble);
  return bubble;
}

/** Centres the bubble over (or, near the window top, under) its anchor and keeps it inside the window. */
function place({ bubble, anchor, doc }: { bubble: HTMLElement; anchor: Element; doc: Document }) {
  const box = anchor.getBoundingClientRect();
  const { offsetWidth: width, offsetHeight: height } = bubble;
  const centre = box.left + box.width / 2;
  const left = Math.min(Math.max(centre - width / 2, 6), doc.documentElement.clientWidth - width - 6);
  const below = box.top - height - gap < 6;
  bubble.style.left = `${left}px`;
  bubble.style.top = `${below ? box.bottom + gap : box.top - height - gap}px`;
  bubble.dataset['side'] = below ? 'below' : 'above';
  bubble.style.setProperty('--tooltip-arrow', `${Math.min(Math.max(centre - left, 10), width - 10)}px`);
}

export function installTooltips(doc: Document = document) {
  const bubble = createBubble(doc);
  let timer = 0;
  let current: Element | null = null;
  // Dialogs resize while they load, so a visible bubble follows its anchor and goes when the anchor does.
  const follow = () => {
    if (!current) return;
    if (!current.isConnected) return hide();
    // A label can change under the pointer (the mic goes from getting ready to recording), so the text follows too.
    adopt(current);
    const text = textOf(current);
    if (text !== bubble.textContent) bubble.textContent = text;
    place({ bubble, anchor: current, doc });
    requestAnimationFrame(follow);
  };
  function hide() {
    clearTimeout(timer);
    current = null;
    if (bubble.matches(':popover-open')) bubble.hidePopover();
  }
  const show = (anchor: Element) => {
    const text = textOf(anchor);
    if (!text || !anchor.isConnected) return;
    current = anchor;
    bubble.textContent = text;
    if (!bubble.matches(':popover-open')) bubble.showPopover();
    place({ bubble, anchor, doc });
    requestAnimationFrame(follow);
  };
  const arm = (event: Event, wait: number) => {
    const anchor = owner(event.target);
    if (!anchor || anchor === current) return;
    adopt(anchor);
    clearTimeout(timer);
    // Moving between neighbouring buttons swaps the text at once instead of waiting again.
    timer = window.setTimeout(() => show(anchor), bubble.matches(':popover-open') ? 0 : wait);
  };
  doc.addEventListener('pointerover', (event) => { if (event.pointerType !== 'touch') arm(event, delay); }, true);
  doc.addEventListener('pointerout', (event) => { if (owner(event.target) === current) hide(); else clearTimeout(timer); }, true);
  doc.addEventListener('focusin', (event) => { if ((event.target as Element).matches?.(':focus-visible')) arm(event, 0); }, true);
  for (const type of ['focusout', 'pointerdown', 'keydown', 'scroll'] as const) doc.addEventListener(type, hide, true);
  window.addEventListener('blur', hide);
}
