// Dialogs and the side sheet: one focus trap, background made inert, focus given back on close.
import { h, hideTip, reducedMotion } from './ui.js';

const FOCUSABLE = 'a[href], button:not([disabled]), input:not([disabled]), textarea:not([disabled]), select, summary, [tabindex]:not([tabindex="-1"])';
const stack = [];

function sync() {
  const top = stack.at(-1);
  document.getElementById('app').inert = stack.length > 0;
  for (const layer of stack) layer.host.inert = layer !== top;
  document.body.classList.toggle('drawer-open', stack.length > 0);
}

function trap(panel, event) {
  if (event.key !== 'Tab') return;
  const items = [...panel.querySelectorAll(FOCUSABLE)].filter((el) => el.offsetParent !== null || el === document.activeElement);
  if (!items.length) return event.preventDefault();
  const first = items[0];
  const last = items.at(-1);
  const outside = !panel.contains(document.activeElement);
  if (event.shiftKey && (document.activeElement === first || outside)) {
    event.preventDefault();
    last.focus();
  } else if (!event.shiftKey && (document.activeElement === last || outside)) {
    event.preventDefault();
    first.focus();
  }
}

window.addEventListener('keydown', (event) => {
  const top = stack.at(-1);
  if (!top) return;
  if (event.key === 'Escape') {
    event.preventDefault();
    top.requestClose();
  } else trap(top.panel, event);
});

/**
 * kind: 'dialog' | 'sheet'. `onClose` runs when the user asks to close; it should call layer.close().
 */
export function openLayer({ kind, label, labelledby = null, onClose = null }) {
  const returnTo = document.activeElement;
  const panel = h('div', { class: kind, role: 'dialog', 'aria-modal': 'true', 'aria-label': labelledby ? null : label, 'aria-labelledby': labelledby, tabindex: -1 });
  const scrim = h('div', { class: 'scrim', onclick: () => layer.requestClose() });
  const host = h('div', { class: `layer layer-${kind}` }, scrim, panel);
  document.getElementById('overlay-root').append(host);

  const layer = {
    kind,
    host,
    panel,
    closed: false,
    requestClose: () => (onClose ? onClose() : layer.close()),
    close() {
      if (layer.closed) return;
      layer.closed = true;
      hideTip();
      stack.splice(stack.indexOf(layer), 1);
      sync();
      const done = () => host.remove();
      if (reducedMotion()) done();
      else {
        host.inert = true;
        host.classList.add('leaving');
        setTimeout(done, 200);
      }
      // The element that opened the layer may have been re-rendered; find it again by id.
      const again = returnTo?.isConnected ? returnTo : returnTo?.id && document.getElementById(returnTo.id);
      again?.focus?.({ preventScroll: true });
    },
  };
  stack.push(layer);
  sync();
  panel.focus({ preventScroll: true });
  return layer;
}

export const layerOpen = () => stack.length > 0;
export const dialogOpen = () => stack.some((layer) => layer.kind === 'dialog');

/** A centred dialog with a title bar. `render` may be called again to replace the content. */
export function openDialog(title, { body = [], foot = null, cls = '' } = {}) {
  const heading = h('h3', { id: `dialog-title-${Date.now()}` }, title);
  const layer = openLayer({ kind: 'dialog', labelledby: heading.id });
  if (cls) layer.panel.classList.add(...cls.split(' '));
  const content = h('div', { class: 'dialog-body' });
  layer.panel.append(
    h('div', { class: 'dialog-head' }, heading, h('button', { type: 'button', class: 'icon-btn', 'aria-label': 'Close', onclick: () => layer.close() }, '✕')),
    content,
    ...(foot ? [h('div', { class: 'dialog-foot' }, foot)] : []),
  );
  layer.render = (nodes, newTitle = null) => {
    if (newTitle) heading.textContent = newTitle;
    content.replaceChildren(...[nodes].flat(Infinity).filter(Boolean));
  };
  layer.render(body);
  return layer;
}
