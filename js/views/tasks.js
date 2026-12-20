// Tasks: capture fast, see what is due, tie every task to a goal.

import { h, today, addDays, dayLabel, fmtDur, dow, weekStartOf, toInputTime, fromInputTime, diffDays } from '../util.js';
import { icon } from '../icons.js';
import { store } from '../store.js';
import { A } from '../actions.js';
import { nav } from '../nav.js';
import { focus } from '../focusctl.js';
import { goalById, goalColor, seasonGoals, blocksFor, dayWindow } from '../engine.js';
import { modal, field, segmented, stepper, goalChips, quickAddBar, emptyState, confirmBox, toast, celebrateAt } from '../ui.js';

let filter = 'open';
let groupMode = 'date';

export function openTaskModal(task, defaults = {}) {
  const s = store.state;
  const t = task ? { ...task } : { title: '', goalId: null, milestoneId: null, due: null, est: null, priority: 0, notes: '', ...defaults };
  const title = h('input', { type: 'text', value: t.title, placeholder: 'What needs doing?', 'aria-label': 'Title' });
  const due = h('input', { type: 'date', value: t.due || '' });
  const notes = h('textarea', { placeholder: 'Anything worth remembering', value: t.notes || '' });
  const msSelect = h('select');
  const fillMs = () => {
    msSelect.replaceChildren(h('option', { value: '' }, 'No milestone'));
    const g = goalById(s, t.goalId);
    (g ? g.milestones.filter((m) => !m.done || m.id === t.milestoneId) : []).forEach((m) => msSelect.append(h('option', { value: m.id, selected: m.id === t.milestoneId }, m.title)));
    msSelect.disabled = !g;
  };
  fillMs();
  msSelect.addEventListener('change', () => { t.milestoneId = msSelect.value || null; });
  const body = h('div.stack',
    field('Title', title),
    field('Goal', goalChips(t.goalId, (id) => { t.goalId = id; t.milestoneId = null; fillMs(); })),
    field('Milestone', msSelect),
    h('div.grid2',
      field('Due', h('div.row', due, h('button.btn.sm.ghost', { type: 'button', onclick: () => { due.value = today(); } }, 'Today'), h('button.btn.sm.ghost', { type: 'button', onclick: () => { due.value = addDays(today(), 1); } }, 'Tomorrow'))),
      field('Time needed', stepper(t.est || 0, { min: 0, max: 480, step: 15, unit: 'm', onChange: (v) => { t.est = v || null; } }))),
    field('Priority', segmented([{ label: 'Normal', value: 0 }, { label: 'Medium', value: 1 }, { label: 'High', value: 2 }], t.priority || 0, (v) => { t.priority = v; })),
    field('Notes', notes));
  modal({
    title: task ? 'Edit task' : 'New task',
    body,
    actions: [
      task && { label: 'Delete', kind: 'danger', icon: 'trash', onClick: () => { A.deleteTask(task.id); toast('Task deleted'); } },
      { label: 'Cancel' },
      { label: task ? 'Save changes' : 'Add task', kind: 'primary', onClick: () => {
        if (!title.value.trim()) { title.focus(); return false; }
        const patch = { title: title.value.trim(), goalId: t.goalId, milestoneId: t.milestoneId, due: due.value || null, est: t.est, priority: t.priority, notes: notes.value };
        if (task) A.updateTask(task.id, patch);
        else A.addTask(patch);
      } },
    ].filter(Boolean),
  });
}

export function openScheduleModal(task) {
  const s = store.state;
  const w = dayWindow(s);
  let date = task.due && task.due >= today() ? task.due : today();
  const guess = () => {
    const busy = blocksFor(s, date);
    const dur = task.est || 45;
    for (let st = Math.max(w.wake + 60, 540); st + dur <= w.sleep - 60; st += 15) {
      if (!busy.some((b) => st < b.start + b.dur && st + dur > b.start)) return st;
    }
    return 540;
  };
  const dInput = h('input', { type: 'date', value: date });
  const tInput = h('input', { type: 'time', value: toInputTime(guess()) });
  dInput.addEventListener('change', () => { date = dInput.value; tInput.value = toInputTime(guess()); });
  const dur = { v: task.est || 45 };
  modal({
    title: 'Schedule this task',
    size: 'sm',
    body: h('div.stack', h('p.muted', task.title), field('Day', dInput), field('Start', tInput), field('Length', stepper(dur.v, { min: 15, max: 480, step: 15, unit: 'm', onChange: (v) => { dur.v = v; } }))),
    actions: [{ label: 'Cancel' }, { label: 'Add to planner', kind: 'primary', onClick: () => {
      A.addBlock({ date: dInput.value, start: fromInputTime(tInput.value), dur: dur.v, goalId: task.goalId, taskId: task.id, title: task.title });
      toast('Scheduled', { action: { label: 'View', run: () => nav.go('planner') } });
    } }],
  });
}

function bucket(t) {
  if (t.done) return 'Done';
  if (!t.due) return 'No date';
  const d = diffDays(today(), t.due);
  if (d < 0) return 'Overdue';
  if (d === 0) return 'Today';
  if (d === 1) return 'Tomorrow';
  if (t.due <= addDays(weekStartOf(today()), 6)) return 'This week';
  return 'Later';
}
const BUCKETS = ['Overdue', 'Today', 'Tomorrow', 'This week', 'Later', 'No date', 'Done'];

export function taskRow(t, { compact = false } = {}) {
  const s = store.state;
  const g = goalById(s, t.goalId);
  const late = !t.done && t.due && t.due < today();
  const cb = h('input.check', { type: 'checkbox', checked: t.done, style: { '--c': g ? goalColor(g) : 'var(--accent)' }, 'aria-label': `Complete ${t.title}`, onchange: (e) => {
    if (A.toggleTask(t.id)) celebrateAt(e.target);
  } });
  return h(`div.task${t.done ? '.done' : ''}`,
    cb,
    h('span.title', { onclick: () => openTaskModal(t), style: 'cursor:pointer' }, t.priority === 2 && !t.done && h('span', { style: 'color:var(--bad);font-weight:700', title: 'High priority' }, '! '), t.title),
    h('span.meta',
      g && !compact && h('span.row', { style: 'gap:6px' }, h('i.dot', { style: { '--c': goalColor(g) } }), g.title),
      t.est && h('span', fmtDur(t.est)),
      t.due && h(`span${late ? '.late' : ''}`, dayLabel(t.due))),
    !compact && h('span.row-actions',
      !t.done && h('button.icon-btn', { type: 'button', title: 'Start focus', 'aria-label': 'Start focus', onclick: () => { if (!focus.active) focus.start({ plannedMin: Math.min(t.est || 25, 90), taskId: t.id, goalId: t.goalId, sound: store.state.settings.sound, volume: store.state.settings.volume }); nav.go('focus'); } }, icon('play', 16)),
      !t.done && h('button.icon-btn', { type: 'button', title: 'Schedule', 'aria-label': 'Schedule', onclick: () => openScheduleModal(t) }, icon('planner', 16)),
      h('button.icon-btn', { type: 'button', title: 'Edit', 'aria-label': 'Edit', onclick: () => openTaskModal(t) }, icon('edit', 16))));
}

export function render(root) {
  const s = store.state;
  const page = h('div.page');
  root.append(page);
  const open = s.tasks.filter((t) => !t.done);
  const counts = { open: open.length, today: open.filter((t) => t.due && t.due <= today()).length, week: open.filter((t) => t.due && t.due <= addDays(today(), 7)).length, done: s.tasks.length - open.length };

  page.append(h('div.page-head',
    h('div', h('h1', 'Tasks'), h('p.sub', `${counts.open} open${counts.today ? `, ${counts.today} due today or overdue` : ''}`)),
    h('div.head-actions',
      segmented([{ label: 'Open', value: 'open' }, { label: 'Due soon', value: 'soon' }, { label: 'No goal', value: 'nogoal' }, { label: 'Done', value: 'done' }], filter, (v) => { filter = v; root.replaceChildren(); render(root); }),
      segmented([{ label: 'By date', value: 'date' }, { label: 'By goal', value: 'goal' }], groupMode, (v) => { groupMode = v; root.replaceChildren(); render(root); }),
      h('button.btn.primary', { type: 'button', onclick: () => openTaskModal() }, icon('plus', 16), 'New task'))));

  page.append(quickAddBar({ autofocus: false }), h('div', { style: 'height:22px' }));

  let list = s.tasks.slice();
  if (filter === 'open') list = list.filter((t) => !t.done);
  else if (filter === 'soon') list = list.filter((t) => !t.done && t.due && t.due <= addDays(today(), 7));
  else if (filter === 'nogoal') list = list.filter((t) => !t.done && !t.goalId);
  else list = list.filter((t) => t.done).sort((a, b) => (b.doneAt || 0) - (a.doneAt || 0)).slice(0, 80);

  if (!list.length) {
    page.append(h('div.card', emptyState(filter === 'done' ? 'check' : 'inbox', filter === 'done' ? 'Nothing finished yet' : 'Your list is clear', filter === 'done' ? 'Completed tasks will collect here.' : 'Type above to capture something. Add a goal with #name, a day like "tomorrow", and a time like "9am" to schedule it too.')));
    return;
  }

  const byDate = (a, b) => (a.due || '9999').localeCompare(b.due || '9999') || (b.priority || 0) - (a.priority || 0) || b.createdAt - a.createdAt;
  const groups = [];
  if (groupMode === 'goal' && filter !== 'done') {
    const goals = seasonGoals(s);
    goals.forEach((g) => groups.push({ key: g.id, title: g.title, color: goalColor(g), items: list.filter((t) => t.goalId === g.id).sort(byDate) }));
    groups.push({ key: 'none', title: 'No goal', color: 'var(--text-3)', items: list.filter((t) => !t.goalId || !goals.some((g) => g.id === t.goalId)).sort(byDate) });
  } else if (filter === 'done') {
    groups.push({ key: 'done', title: 'Recently completed', items: list });
  } else {
    BUCKETS.forEach((b) => groups.push({ key: b, title: b, items: list.filter((t) => bucket(t) === b).sort(byDate), tone: b === 'Overdue' ? 'var(--bad)' : null }));
  }
  const card = h('div.card.tight');
  groups.filter((g) => g.items.length).forEach((g, i) => {
    card.append(h('div.row', { style: `padding:${i ? '18px' : '4px'} 12px 6px;gap:10px` }, g.color && h('i.dot', { style: { '--c': g.color } }), h('b', { style: g.tone ? `color:${g.tone}` : '' }, g.title), h('span.faint', g.items.length)), ...g.items.map((t) => taskRow(t)));
  });
  page.append(card);
}
