// Shared interface pieces: toasts, modals, popovers, form controls, quick add.

import { h, $, esc } from './util.js';
import { icon } from './icons.js';
import { store } from './store.js';
import { A } from './actions.js';
import { goalColor, parseQuick, seasonGoals, goalById } from './engine.js';

const layer = () => document.getElementById('layer');

export function toast(msg, opts = {}) {
  let box = $('.toasts', layer());
  if (!box) {
    box = h('div.toasts');
    layer().append(box);
  }
  const el = h('div.toast', { role: 'status' }, h('span', msg), opts.action && h('button.toast-act', { onclick: () => { opts.action.run(); el.remove(); } }, opts.action.label));
  box.append(el);
  setTimeout(() => {
    el.classList.add('out');
    setTimeout(() => el.remove(), 250);
  }, opts.ms || 3600);
}

export function modal({ title, body, actions = [], size = '', onClose, plain = false }) {
  const back = h('div.backdrop');
  const close = () => {
    document.removeEventListener('keydown', onKey, true);
    back.classList.add('out');
    setTimeout(() => { back.remove(); document.dispatchEvent(new Event('lodestar:redraw')); }, 160);
    onClose && onClose();
  };
  const onKey = (e) => {
    if (e.key === 'Escape') {
      e.stopPropagation();
      close();
    }
  };
  const foot = actions.length
    ? h('div.modal-foot', actions.map((a) => h(`button.btn${a.kind ? '.' + a.kind : ''}`, { type: 'button', onclick: async () => { const r = a.onClick ? await a.onClick(api) : undefined; if (r !== false) close(); } }, a.icon && icon(a.icon, 16), a.label)))
    : null;
  const box = h(`div.modal${size ? '.' + size : ''}${plain ? '.plain' : ''}`, { role: 'dialog', 'aria-modal': 'true', 'aria-label': title || 'Dialog' },
    title && h('div.modal-head', h('h2', title), h('button.icon-btn', { type: 'button', 'aria-label': 'Close', onclick: close }, icon('x', 18))),
    h('div.modal-body', body),
    foot
  );
  back.append(box);
  back.addEventListener('mousedown', (e) => { if (e.target === back) close(); });
  layer().append(back);
  document.addEventListener('keydown', onKey, true);
  const first = $('input:not([type=checkbox]):not([type=radio]), textarea, select', box);
  setTimeout(() => first && first.focus(), 30);
  const api = { close, el: box };
  return api;
}

export function confirmBox(message, { confirm = 'Delete', kind = 'danger', title = 'Are you sure?' } = {}) {
  return new Promise((resolve) => {
    let answered = false;
    modal({
      title,
      size: 'sm',
      body: h('p.muted', message),
      onClose: () => !answered && resolve(false),
      actions: [
        { label: 'Cancel', onClick: () => { answered = true; resolve(false); } },
        { label: confirm, kind, onClick: () => { answered = true; resolve(true); } },
      ],
    });
  });
}

export function popover(anchor, content, { align = 'left' } = {}) {
  const r = anchor.getBoundingClientRect();
  const pop = h('div.popover', { style: { top: `${r.bottom + 8}px` } }, content);
  const back = h('div.pop-back', { onmousedown: (e) => { if (e.target === back) done(); } }, pop);
  layer().append(back);
  const w = pop.offsetWidth;
  const left = align === 'right' ? r.right - w : r.left;
  pop.style.left = `${Math.max(8, Math.min(left, window.innerWidth - w - 8))}px`;
  if (r.bottom + pop.offsetHeight + 16 > window.innerHeight) pop.style.top = `${Math.max(8, r.top - pop.offsetHeight - 8)}px`;
  const onKey = (e) => e.key === 'Escape' && done();
  document.addEventListener('keydown', onKey);
  function done() {
    document.removeEventListener('keydown', onKey);
    back.remove();
  }
  return { close: done, el: pop };
}

export const field = (label, control, hint) => h('label.field', h('span.field-label', label), control, hint && h('span.hint', hint));

export function segmented(options, value, onChange, cls = '') {
  const wrap = h(`div.seg${cls ? '.' + cls : ''}`, { role: 'tablist' });
  options.forEach((o) => {
    const b = h('button', { type: 'button', role: 'tab', class: o.value === value ? 'on' : '', 'aria-selected': o.value === value, onclick: () => {
      $('.on', wrap)?.classList.remove('on');
      b.classList.add('on');
      onChange(o.value);
    } }, o.icon && icon(o.icon, 15), o.label);
    wrap.append(b);
  });
  return wrap;
}

export function stepper(value, { min = 0, max = 99, step = 1, unit = '', onChange }) {
  let v = value;
  const out = h('span.step-val', `${v}${unit}`);
  const set = (n) => {
    v = Math.max(min, Math.min(max, +(n).toFixed(2)));
    out.textContent = `${v}${unit}`;
    onChange(v);
  };
  return h('div.stepper', h('button', { type: 'button', 'aria-label': 'Decrease', onclick: () => set(v - step) }, '−'), out, h('button', { type: 'button', 'aria-label': 'Increase', onclick: () => set(v + step) }, '+'));
}

export function goalChips(selected, onChange, { allowNone = true, goals } = {}) {
  const list = goals || seasonGoals(store.state);
  const wrap = h('div.chip-row');
  const draw = (sel) => {
    wrap.replaceChildren();
    if (allowNone) wrap.append(h('button.chip.sel-chip', { type: 'button', class: !sel ? 'on' : '', onclick: () => { onChange(null); draw(null); } }, 'No goal'));
    list.forEach((g) => wrap.append(h('button.chip.sel-chip', { type: 'button', class: sel === g.id ? 'on' : '', style: { '--c': goalColor(g) }, onclick: () => { onChange(g.id); draw(g.id); } }, h('i.dot'), g.title)));
  };
  draw(selected);
  return wrap;
}

export const goalDot = (g) => h('i.dot', { style: { '--c': goalColor(g) } });
export const pill = (text, tone = 'info') => h(`span.pill.${tone}`, text);

export function emptyState(ico, title, text, action) {
  return h('div.empty', h('div.empty-ico', icon(ico, 28)), h('h3', title), text && h('p.muted', text), action && h('button.btn.primary', { type: 'button', onclick: action.run }, action.label));
}

export function celebrate(x, y) {
  const colors = ['var(--accent)', 'var(--g1)', 'var(--g3)', 'var(--g5)', 'var(--g7)'];
  for (let i = 0; i < 14; i++) {
    const a = (Math.PI * 2 * i) / 14 + Math.random() * 0.4;
    const d = 26 + Math.random() * 30;
    const p = h('i.spark', { style: { left: `${x}px`, top: `${y}px`, background: colors[i % colors.length], '--dx': `${Math.cos(a) * d}px`, '--dy': `${Math.sin(a) * d}px` } });
    layer().append(p);
    setTimeout(() => p.remove(), 700);
  }
}
export const celebrateAt = (el) => {
  const r = el.getBoundingClientRect();
  celebrate(r.left + r.width / 2, r.top + r.height / 2);
};

// Quick add bar with live chips showing what was understood.

export function quickAddBar({ placeholder = 'Capture a task, try "Review notes tomorrow 9am 45m #study"', onAdded, autofocus = false } = {}) {
  const input = h('input.qa-input', { type: 'text', placeholder, autocomplete: 'off', spellcheck: false, 'aria-label': 'Quick add task' });
  const chips = h('div.qa-chips');
  const draw = () => {
    chips.replaceChildren();
    const v = input.value.trim();
    if (!v) return;
    const p = parseQuick(v, store.state);
    p.chips.forEach((c) => {
      const g = c.goalId && goalById(store.state, c.goalId);
      chips.append(h(`span.qa-chip.${c.kind}`, g ? { style: { '--c': goalColor(g) } } : null, g && h('i.dot'), c.label));
    });
  };
  input.addEventListener('input', draw);
  input.addEventListener('keydown', (e) => {
    if (e.key !== 'Enter' || !input.value.trim()) return;
    const p = parseQuick(input.value, store.state);
    const t = A.createFromQuick(p);
    if (!t) return;
    input.value = '';
    draw();
    toast(p.time !== null ? 'Task added and scheduled' : 'Task added');
    onAdded && onAdded(t);
  });
  const el = h('div.qa', h('div.qa-row', icon('plus', 18), input, h('kbd', 'Enter')), chips);
  if (autofocus) setTimeout(() => input.focus(), 40);
  el.input = input;
  return el;
}

export { esc };
