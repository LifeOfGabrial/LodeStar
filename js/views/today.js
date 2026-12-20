// Today: the day at a glance, what matters most, and what to do next.

import { h, today, longDate, fmtTime, fmtDur, fmtHours, greeting, nowMins, plural, weekStartOf, addDays, sum, dayLabel } from '../util.js';
import { icon } from '../icons.js';
import { store } from '../store.js';
import { A } from '../actions.js';
import { nav } from '../nav.js';
import { focus } from '../focusctl.js';
import { activeSeason, seasonProgress, seasonGoals, goalById, goalColor, blocksFor, dayFocusMinutes, streak, signals, plannedByGoal, investedByGoal, TIERS } from '../engine.js';
import { ring } from '../charts.js';
import { quickAddBar, emptyState, celebrateAt, toast } from '../ui.js';
import { taskRow } from './tasks.js';

const LINES = [
  'Small steps, taken daily, move mountains.',
  'Protect the first hour. Everything else follows.',
  'You do not need more time, you need a clearer next step.',
  'Progress is quiet. Keep showing up.',
  'One deep session beats five distracted ones.',
  'Decide what matters, then let the rest wait.',
];

function installHint() {
  const standalone = window.navigator.standalone || (window.matchMedia && matchMedia('(display-mode: standalone)').matches);
  let dismissed = false;
  try { dismissed = localStorage.getItem('lodestar.installHint') === '1'; } catch (e) { /* optional */ }
  if (store.mode !== 'local' || standalone || dismissed) return null;
  const ios = /iphone|ipad|ipod/i.test(navigator.userAgent);
  const box = h('div.signal.info', h('div.sig-ico', icon('sparkles', 17)), h('div', { style: 'flex:1' },
    h('h4', 'Keep Lodestar on your home screen'),
    h('p', ios ? 'In Safari, tap the Share button, then Add to Home Screen. It opens like a normal app and your plans stay on this phone.' : 'Open your browser menu and choose Install app or Add to Home screen. Your plans stay on this device.')),
    h('button.icon-btn', { type: 'button', 'aria-label': 'Dismiss', onclick: () => { try { localStorage.setItem('lodestar.installHint', '1'); } catch (e) { /* optional */ } box.remove(); } }, icon('x', 16)));
  return box;
}

function startBlock(b) {
  if (focus.active) return nav.go('focus');
  const st = store.state.settings;
  focus.start({ plannedMin: Math.min(b.dur, 120), goalId: b.goalId, taskId: b.taskId || null, blockId: b.id, sound: st.sound, volume: st.volume });
  nav.go('focus');
}

function timelineItem(b) {
  const s = store.state;
  const g = goalById(s, b.goalId);
  const now = nowMins();
  const isNow = b.start <= now && now < b.start + b.dur;
  const task = b.taskId && s.tasks.find((t) => t.id === b.taskId);
  const color = g ? goalColor(g) : 'var(--text-3)';
  const canWork = b.kind !== 'event';
  return h('div.tl-item',
    h('div.tl-time', fmtTime(b.start)),
    h(`div.tl-card${b.kind === 'event' ? '.event' : ''}${b.done ? '.done' : ''}${isNow ? '.now' : ''}`, { style: { '--c': color } },
      canWork && h('input.check', { type: 'checkbox', checked: !!b.done, style: { '--c': color }, 'aria-label': `Mark ${b.title} done`, onchange: (e) => { A.toggleBlock(b); if (e.target.checked) celebrateAt(e.target); } }),
      h('div', { style: 'flex:1;min-width:0' }, h('div.t', b.title || (g && g.title) || 'Block'), h('div.s', `${fmtTime(b.start)} to ${fmtTime(b.start + b.dur)} · ${fmtDur(b.dur)}${g ? ' · ' + g.title : ''}${b.kind === 'routine' ? ' · routine' : ''}${task ? '' : ''}`)),
      canWork && !b.done && h('button.icon-btn', { type: 'button', title: 'Start focus on this', 'aria-label': 'Start focus', onclick: () => startBlock(b) }, icon('play', 17))));
}

export function render(root) {
  const s = store.state;
  const page = h('div.page');
  root.append(page);
  const date = today();
  const season = activeSeason(s);
  const prog = seasonProgress(season);
  const blocks = blocksFor(s, date);
  const work = blocks.filter((b) => b.kind !== 'event');
  const doneWork = work.filter((b) => b.done).length;
  const ritual = s.ritual[date] || {};
  const focusToday = dayFocusMinutes(s, date);
  const st = streak(s);
  const name = s.settings.name ? `, ${s.settings.name}` : '';
  const dayPct = work.length ? doneWork / work.length : 0;

  page.append(h('div.hero',
    h('div', h('p.muted', longDate(date)), h('h1', `${greeting()}${name}`), h('p.quote', LINES[new Date().getDate() % LINES.length]),
      season && h('div.season-line',
        h('div', h('b', season.name), h('div.faint', { style: 'font-size:13px' }, `Week ${prog.week} of ${prog.weeks} · ${plural(prog.remaining, 'day')} left`)),
        h('div.bar', h('i', { style: { width: `${prog.pct * 100}%` } }))),
      h('div.row.wrap', { style: 'margin-top:20px' },
        h('button.btn.primary', { type: 'button', onclick: () => { if (!focus.active) focus.start({ plannedMin: s.settings.focusLen, sound: s.settings.sound, volume: s.settings.volume }); nav.go('focus'); } }, icon('play', 16), focus.active ? 'Return to focus' : `Focus for ${s.settings.focusLen} min`),
        h('button.btn', { type: 'button', onclick: () => nav.run('morning') }, icon('sun', 16), 'Plan my day'),
        h('button.btn', { type: 'button', onclick: () => nav.run('evening') }, icon('moon', 16), 'Close my day'))),
    ring(dayPct, { size: 150, stroke: 12, center: work.length ? `${doneWork}/${work.length}` : '0', sub: 'blocks done' })));

  page.append(h('div', { style: 'height:22px' }));
  const hint = installHint();
  if (hint) page.append(hint, h('div', { style: 'height:22px' }));

  const left = h('div.stack');
  const right = h('div.stack');
  page.append(h('div.cols', left, right));

  // The three that matter
  const pri = ritual.priorities || ['', '', ''];
  left.append(h('div.card',
    h('div.card-head', h('h3', 'The three that matter today'), h('span.faint', 'If only these happen, it was a good day')),
    h('div.stack.sm', [0, 1, 2].map((i) => h('div.priority', h('span.n', i + 1),
      h('input', { type: 'text', value: pri[i] || '', placeholder: i === 0 ? 'The one thing that would make today a win' : 'Another that matters', 'aria-label': `Priority ${i + 1}`, oninput: (e) => { const next = [...(store.state.ritual[date]?.priorities || ['', '', ''])]; next[i] = e.target.value; A.setRitual(date, { priorities: next }, { silent: true }); } }))))));

  left.append(quickAddBar({ placeholder: 'Capture something for today, like "Email supervisor 3pm #study"' }));

  // Schedule
  const sched = h('div.card');
  sched.append(h('div.card-head', h('h3', 'Your schedule'), h('button.btn.sm.ghost', { type: 'button', onclick: () => nav.go('planner') }, 'Open planner', icon('arrow', 14))));
  if (!blocks.length) sched.append(emptyState('planner', 'A clear day', 'Nothing is scheduled. Give your most important goal a protected block.', { label: 'Plan the week', run: () => nav.go('planner', 'autoplan') }));
  else sched.append(h('div.timeline', blocks.map(timelineItem)));
  left.append(sched);

  // Tasks
  const due = s.tasks.filter((t) => !t.done && t.due && t.due <= date).sort((a, b) => a.due.localeCompare(b.due) || (b.priority || 0) - (a.priority || 0));
  const doneToday = s.tasks.filter((t) => t.done && t.doneAt && new Date(t.doneAt).toDateString() === new Date().toDateString());
  left.append(h('div.card',
    h('div.card-head', h('h3', 'Tasks due'), h('span.faint', `${due.length} open${doneToday.length ? ` · ${doneToday.length} finished today` : ''}`)),
    due.length ? h('div', due.slice(0, 8).map((t) => taskRow(t))) : h('p.muted', 'Nothing due. Pull something forward from your list, or enjoy the space.'),
    due.length > 8 && h('button.btn.sm.ghost', { type: 'button', onclick: () => nav.go('tasks') }, `See ${due.length - 8} more`)));

  // Right column: stats
  right.append(h('div.card', h('div.grid2',
    h('div.stat', h('span.num', fmtHours(focusToday) || '0h'), h('span.lbl', 'focused today')),
    h('div.stat', h('span.num', st), h('span.lbl', st === 1 ? 'day streak' : 'day streak')))));

  // Goals this week
  const goals = seasonGoals(s);
  if (goals.length) {
    const ws = weekStartOf(date);
    const planned = plannedByGoal(s, ws, addDays(ws, 6));
    const inv = investedByGoal(s, ws, addDays(ws, 6));
    right.append(h('div.card',
      h('div.card-head', h('h3', 'Goals this week'), h('button.btn.sm.ghost', { type: 'button', onclick: () => nav.go('goals') }, 'All goals')),
      h('div.stack', goals.slice().sort((a, b) => TIERS[a.tier].order - TIERS[b.tier].order).map((g) => {
        const done = (inv[g.id] || 0) / 60;
        const pl = (planned[g.id] || 0) / 60;
        return h('div.goal-meter', h('div.top', h('span.row', { style: 'gap:8px' }, h('i.dot', { style: { '--c': goalColor(g) } }), g.title), h('span.faint', `${done.toFixed(1)} / ${g.hours}h`)),
          h('div.bar', { style: { '--c': goalColor(g) } }, h('i', { style: { width: `${Math.min(100, (done / Math.max(g.hours, 0.5)) * 100)}%` } })),
          pl < g.hours * 0.6 && h('div.faint', { style: 'font-size:12px;margin-top:4px' }, `Only ${pl.toFixed(1)}h planned`));
      }))));
  }

  // Signals
  const sigs = signals(s).slice(0, 4);
  if (sigs.length) {
    right.append(h('div.card',
      h('div.card-head', h('h3', 'Worth a look')),
      h('div.stack.sm', sigs.map((sg) => h(`div.signal.${sg.tone}`, h('div.sig-ico', icon(sg.tone === 'win' ? 'flame' : sg.tone === 'info' ? 'bulb' : 'flag', 17)), h('div', h('h4', sg.title), h('p', sg.body), sg.action && h('button.btn.sm', { type: 'button', onclick: () => nav.run(sg.action.run) }, sg.action.label)))))));
  }
}
