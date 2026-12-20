// App entry: loads data, draws the shell and swaps views when the route or data changes.

import { h, $, $$, html, cfg, fmtClock, today } from './util.js';
import { icon } from './icons.js';
import { store, exportBackup } from './store.js';
import { nav } from './nav.js';
import { focus } from './focusctl.js';
import { A } from './actions.js';
import { modal, toast, field } from './ui.js';
import { goalById, seasonGoals } from './engine.js';
import { ACCENTS } from './accents.js';

const ROUTES = [
  { id: 'today', label: 'Today', icon: 'today' },
  { id: 'goals', label: 'Goals', icon: 'goals' },
  { id: 'planner', label: 'Planner', icon: 'planner' },
  { id: 'tasks', label: 'Tasks', icon: 'tasks' },
  { id: 'focus', label: 'Focus', icon: 'focus' },
  { id: 'journal', label: 'Journal', icon: 'journal' },
  { id: 'review', label: 'Review', icon: 'review' },
  { id: 'insights', label: 'Insights', icon: 'insights' },
  { id: 'settings', label: 'Settings', icon: 'settings' },
];

const loaders = {
  today: () => import('./views/today.js'),
  goals: () => import('./views/goals.js'),
  planner: () => import('./views/planner.js'),
  tasks: () => import('./views/tasks.js'),
  focus: () => import('./views/focus.js'),
  journal: () => import('./views/journal.js'),
  review: () => import('./views/review.js'),
  insights: () => import('./views/insights.js'),
  settings: () => import('./views/settings.js'),
};

let cleanup = null;
let shellEls = null;
let renderToken = 0;

const LOGO = `<svg viewBox="0 0 64 64" aria-hidden="true"><circle cx="32" cy="32" r="21" fill="none" stroke="var(--accent)" stroke-opacity=".35" stroke-width="2"/><path d="M32 6l5.6 20.4L58 32l-20.4 5.6L32 58l-5.6-20.4L6 32l20.4-5.6z" fill="var(--accent)"/><circle cx="32" cy="32" r="3.6" fill="var(--bg)"/></svg>`;

export function applyTheme() {
  const s = store.state.settings;
  const resolved = s.theme === 'auto' ? (matchMedia('(prefers-color-scheme: light)').matches ? 'light' : 'dark') : s.theme;
  document.documentElement.dataset.theme = resolved;
  const a = ACCENTS[s.accent] || ACCENTS.amber;
  const c = resolved === 'light' ? a.light : a.dark;
  const root = document.documentElement.style;
  root.setProperty('--accent', c.hex);
  root.setProperty('--accent-rgb', c.rgb);
  root.setProperty('--accent-ink', c.ink);
  try { localStorage.setItem('lodestar.theme', s.theme); } catch (e) { /* optional */ }
  const meta = $('meta[name=theme-color]');
  if (meta) meta.content = resolved === 'light' ? '#f4f1ea' : '#0b121a';
  cfg.h24 = !!s.h24;
  cfg.weekStart = s.weekStart;
}

function buildShell() {
  const app = $('#app');
  app.replaceChildren();
  const main = h('main.main#main');
  const taskCount = h('span.count');
  const saveState = h('div.save-state', h('i'), h('span', 'Saved'));
  const side = h('aside.side',
    h('div.brand', html(LOGO), 'Lodestar'),
    h('nav.nav', { 'aria-label': 'Main' }, ROUTES.map((r) => h('a', { href: `#/${r.id}`, dataset: { route: r.id } }, icon(r.icon, 19), r.label, r.id === 'tasks' && taskCount))),
    h('div.side-foot',
      h('button.cmd-hint', { type: 'button', onclick: openPalette }, icon('search', 16), 'Search or jump', h('kbd', navigator.platform.includes('Mac') ? '⌘K' : 'Ctrl K')),
      saveState)
  );
  const MORE = ['goals', 'journal', 'review', 'insights', 'settings'];
  const moreBtn = h('button', { type: 'button', dataset: { route: 'more' }, onclick: openMore }, icon('grid', 22), 'More');
  const mobile = h('nav.mobile-nav', { 'aria-label': 'Main' }, ...['today', 'planner', 'tasks', 'focus'].map((id) => {
    const r = ROUTES.find((x) => x.id === id);
    return h('a', { href: `#/${id}`, dataset: { route: id } }, icon(r.icon, 22), r.label);
  }), moreBtn);
  const mini = h('div');
  app.append(h('div.shell', side, main), mobile, mini);
  shellEls = { main, taskCount, saveState, mobile, side, mini };
  store.onStatus(paintStatus);
  paintStatus(store.status);
}

function paintStatus(st) {
  if (!shellEls) return;
  const label = { saved: 'All changes saved', saving: 'Saving…', error: 'Could not save, retrying', local: 'Saved in this browser' }[st] || 'Saved';
  shellEls.saveState.className = `save-state ${st}`;
  shellEls.saveState.lastChild.textContent = label;
}

const MORE_ROUTES = ['goals', 'journal', 'review', 'insights', 'settings'];

function openMore() {
  const back = h('div.backdrop.sheet-back', { onmousedown: (e) => e.target === back && close() });
  const close = () => { back.classList.add('out'); setTimeout(() => back.remove(), 160); };
  const items = MORE_ROUTES.map((id) => ROUTES.find((r) => r.id === id));
  back.append(h('div.sheet', { role: 'dialog', 'aria-label': 'More' },
    h('div.sheet-grip'),
    h('div.sheet-grid', ...items.map((r) => h(`a${nav.route() === r.id ? '.on' : ''}`, { href: `#/${r.id}`, onclick: close }, icon(r.icon, 26), r.label)))));
  $('#layer').append(back);
}

function paintNav(route) {
  $$('[data-route]').forEach((a) => a.classList.toggle('on', a.dataset.route === route || (a.dataset.route === 'more' && MORE_ROUTES.includes(route))));
  const open = store.state.tasks.filter((t) => !t.done && t.due && t.due <= today()).length;
  shellEls.taskCount.textContent = open || '';
}

async function show() {
  if (!store.state.onboarded) {
    const { render } = await import('./views/onboarding.js');
    if (cleanup) { try { cleanup(); } catch (e) { /* ignore */ } cleanup = null; }
    $('#app').replaceChildren();
    shellEls = null;
    const root = h('div');
    $('#app').append(root);
    cleanup = render(root, { done: () => { buildShell(); show(); } }) || null;
    return;
  }
  if (!shellEls) buildShell();
  let route = nav.route();
  if (!loaders[route]) route = 'today';
  const token = ++renderToken;
  const mod = await loaders[route]();
  if (token !== renderToken) return;
  const main = shellEls.main;
  const scroll = main.scrollTop;
  const ae = document.activeElement;
  const qa = ae && ae.classList && ae.classList.contains('qa-input') ? { value: ae.value, pos: ae.selectionStart } : null;
  if (cleanup) { try { cleanup(); } catch (e) { /* ignore */ } cleanup = null; }
  main.replaceChildren();
  paintNav(route);
  const out = mod.render(main, { route });
  if (typeof out === 'function') cleanup = out;
  // Keep the scroll position on a redraw, start at the top on a new screen.
  main.scrollTop = route === renderedRoute ? scroll : 0;
  renderedRoute = route;
  if (qa) {
    const box = main.querySelector('.qa-input');
    if (box) { box.value = qa.value; box.focus(); box.setSelectionRange(qa.pos, qa.pos); box.dispatchEvent(new Event('input')); }
  }
  paintMini();
}
let renderedRoute = null;

function paintMini() {
  if (!shellEls) return;
  const box = shellEls.mini;
  box.replaceChildren();
  const a = focus.active;
  if (!a || nav.route() === 'focus') return;
  const t = h('span.t', fmtClock(focus.remainingSec(a)));
  const task = a.taskId && store.state.tasks.find((x) => x.id === a.taskId);
  const g = goalById(store.state, a.goalId);
  box.append(h(`div.mini-timer${a.pausedAt ? '.paused' : ''}`, { role: 'button', tabindex: 0, 'aria-label': 'Open focus session', onclick: () => nav.go('focus'), onkeydown: (e) => e.key === 'Enter' && nav.go('focus') },
    icon(a.mode === 'focus' ? 'focus' : 'coffee', 22), h('div', t, h('small', task ? task.title : g ? g.title : a.mode === 'focus' ? 'Focus session' : 'Break')),
    h('button.icon-btn', { type: 'button', 'aria-label': a.pausedAt ? 'Resume' : 'Pause', onclick: (e) => { e.stopPropagation(); a.pausedAt ? focus.resume() : focus.pause(); paintMini(); } }, icon(a.pausedAt ? 'play' : 'pause', 18))));
}

// Redraw the current view when data changes, unless you are typing in it.
let redrawTimer = null;
function onData() {
  if (!shellEls && store.state.onboarded) return;
  applyTheme();
  clearTimeout(redrawTimer);
  redrawTimer = setTimeout(() => {
    if (document.querySelector('.backdrop')) return paintMiniAndNav();
    show();
  }, 30);
}
function paintMiniAndNav() {
  if (!shellEls) return;
  paintNav(nav.route());
  paintMini();
}

// Command palette

function openPalette() {
  const s = store.state;
  const cmds = [
    ...ROUTES.map((r) => ({ label: `Go to ${r.label}`, icon: r.icon, hint: 'Navigate', run: () => nav.go(r.id) })),
    { label: 'New task', icon: 'plus', hint: 'Action', run: () => nav.run('newTask') },
    { label: 'New goal', icon: 'goals', hint: 'Action', run: () => nav.run('newGoal') },
    { label: 'Start a 25 minute focus session', icon: 'play', hint: 'Focus', run: () => { if (!focus.active) focus.start({ plannedMin: 25 }); nav.go('focus'); } },
    { label: 'Start a 50 minute focus session', icon: 'play', hint: 'Focus', run: () => { if (!focus.active) focus.start({ plannedMin: 50 }); nav.go('focus'); } },
    { label: 'Auto-plan this week', icon: 'wand', hint: 'Planner', run: () => nav.go('planner', 'autoplan') },
    { label: 'Plan my day', icon: 'sun', hint: 'Ritual', run: () => nav.run('morning') },
    { label: 'Close my day', icon: 'moon', hint: 'Ritual', run: () => nav.run('evening') },
    { label: 'Toggle light and dark', icon: 'sun', hint: 'Theme', run: () => { store.update((st) => { st.settings.theme = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark'; }); } },
    { label: 'Download a backup', icon: 'download', hint: 'Data', run: exportBackup },
    ...seasonGoals(s).map((g) => ({ label: g.title, icon: 'target', hint: 'Goal', run: () => nav.go('goals') })),
    ...s.tasks.filter((t) => !t.done).slice(0, 80).map((t) => ({ label: t.title, icon: 'tasks', hint: 'Task', run: () => nav.run('editTask', t.id) })),
  ];
  let sel = 0;
  let list = cmds;
  const input = h('input', { type: 'text', placeholder: 'Type a command, a task or a goal', 'aria-label': 'Search', autocomplete: 'off' });
  const box = h('div.palette-list', { role: 'listbox' });
  const back = h('div.backdrop', { onmousedown: (e) => e.target === back && close() }, h('div.palette', input, box));
  const draw = () => {
    box.replaceChildren();
    list.slice(0, 40).forEach((c, i) => box.append(h(`button.palette-item${i === sel ? '.on' : ''}`, { type: 'button', role: 'option', onmouseenter: () => { sel = i; mark(); }, onclick: () => pick(c) }, icon(c.icon, 17), c.label, h('small', c.hint))));
    if (!list.length) box.append(h('p.muted', { style: 'padding:16px' }, 'Nothing matches. Press Enter to add it as a task.'));
  };
  const mark = () => $$('.palette-item', box).forEach((el, i) => el.classList.toggle('on', i === sel));
  const pick = (c) => { close(); setTimeout(c.run, 30); };
  const close = () => { document.removeEventListener('keydown', onKey, true); back.remove(); };
  const onKey = (e) => {
    if (e.key === 'Escape') { e.stopPropagation(); close(); }
    else if (e.key === 'ArrowDown') { e.preventDefault(); sel = Math.min(sel + 1, Math.min(list.length, 40) - 1); mark(); $('.on', box)?.scrollIntoView({ block: 'nearest' }); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); sel = Math.max(sel - 1, 0); mark(); $('.on', box)?.scrollIntoView({ block: 'nearest' }); }
    else if (e.key === 'Enter') {
      e.preventDefault();
      if (list[sel]) pick(list[sel]);
      else if (input.value.trim()) { A.addTask({ title: input.value.trim() }); close(); toast('Task added'); }
    }
  };
  input.addEventListener('input', () => {
    const q = input.value.toLowerCase().trim();
    list = q ? cmds.filter((c) => q.split(/\s+/).every((w) => c.label.toLowerCase().includes(w))) : cmds;
    sel = 0;
    draw();
  });
  document.addEventListener('keydown', onKey, true);
  $('#layer').append(back);
  draw();
  input.focus();
}

function bindKeys() {
  document.addEventListener('keydown', (e) => {
    if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
      e.preventDefault();
      if (store.state.onboarded) openPalette();
      return;
    }
    const tag = (document.activeElement && document.activeElement.tagName) || '';
    if (/INPUT|TEXTAREA|SELECT/.test(tag) || e.metaKey || e.ctrlKey || e.altKey || document.querySelector('.backdrop')) return;
    if (!store.state.onboarded) return;
    if (e.key === 'n') { e.preventDefault(); nav.run('newTask'); }
    else if (e.key === 'f') { e.preventDefault(); nav.go('focus'); }
    else if (e.key === '/') { e.preventDefault(); openPalette(); }
  });
}

async function boot() {
  await store.load();
  applyTheme();
  const handlers = await Promise.all([import('./views/tasks.js'), import('./views/goals.js'), import('./views/journal.js')]);
  nav.handlers.newTask = () => handlers[0].openTaskModal();
  nav.handlers.editTask = (id) => handlers[0].openTaskModal(store.state.tasks.find((t) => t.id === id));
  nav.handlers.newGoal = () => handlers[1].openGoalModal();
  nav.handlers.morning = () => handlers[2].openMorning();
  nav.handlers.evening = () => handlers[2].openEvening();
  nav.handlers.autoplan = () => nav.go('planner', 'autoplan');
  nav.handlers.goals = () => nav.go('goals');
  nav.handlers.tasks = () => nav.go('tasks');
  store.subscribe(onData);
  focus.on('change', () => paintMini());
  focus.on('tick', () => {
    const a = focus.active;
    if (a) document.title = `${fmtClock(focus.remainingSec(a))} · ${a.mode === 'focus' ? 'Focus' : 'Break'}`;
    if (shellEls && nav.route() !== 'focus') {
      const t = $('.mini-timer .t');
      if (t) t.textContent = fmtClock(focus.remainingSec(a));
    }
  });
  focus.on('complete', ({ active, record, completed }) => {
    paintMini();
    if (nav.route() !== 'focus' && active.mode === 'focus') toast(completed ? 'Focus session complete' : 'Session saved', { action: record ? { label: 'Rate it', run: () => nav.go('focus') } : null, ms: 6000 });
  });
  document.addEventListener('lodestar:conflict', () => toast('Another tab saved newer changes, so we loaded them'));
  window.addEventListener('hashchange', show);
  document.addEventListener('lodestar:redraw', () => { if (!document.querySelector('.backdrop')) onData(); });
  window.addEventListener('online', () => store.flush());
  bindKeys();
  focus.resumeIfAny();
  if ('serviceWorker' in navigator && location.protocol.startsWith('http')) navigator.serviceWorker.register('sw.js').catch(() => {});
  await show();
}

boot().catch((e) => {
  console.error(e);
  document.getElementById('app').textContent = `Something went wrong while starting: ${e.message}`;
});

export { openPalette, field, modal };
