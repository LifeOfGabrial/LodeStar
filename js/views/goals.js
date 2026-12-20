// Goals: seasons, tiers, weekly hours, milestones, and how each goal is trending.

import { h, today, addDays, diffDays, dayMonth, fmtHours, rangeLabel, plural, uid, weekStartOf, sum } from '../util.js';
import { icon } from '../icons.js';
import { store } from '../store.js';
import { A } from '../actions.js';
import { nav } from '../nav.js';
import { TIERS, activeSeason, seasonGoals, goalColor, goalTrajectory, seasonProgress, investedByGoal, plannedByGoal, weeklyCapacityHours, goalById } from '../engine.js';
import { modal, field, stepper, confirmBox, toast, emptyState, pill, celebrateAt } from '../ui.js';
import { ring } from '../charts.js';
import { taskRow, openTaskModal } from './tasks.js';

export function openGoalModal(goal, defaults = {}) {
  const s = store.state;
  const g = goal ? { ...goal, milestones: goal.milestones.map((m) => ({ ...m })) } : { title: '', why: '', tier: 'secondary', hours: 4, color: ((seasonGoals(s).length) % 8) + 1, milestones: [], ...defaults };
  if (!s.activeSeason && !goal) return openSeasonModal();
  const title = h('input', { type: 'text', value: g.title, placeholder: 'Ship my portfolio site', 'aria-label': 'Goal' });
  const why = h('input', { type: 'text', value: g.why, placeholder: 'Why does this matter to you?' });
  const tierBox = h('div.tier-pick');
  const hours = { el: null };
  const drawTier = () => {
    tierBox.replaceChildren(...Object.entries(TIERS).map(([k, v]) => h(`button.tier-opt${g.tier === k ? '.on' : ''}`, { type: 'button', onclick: () => { if (!goal && g.hours === TIERS[g.tier].hours) { g.hours = v.hours; if (hours.el) hours.el.replaceWith((hours.el = makeHours())); } g.tier = k; drawTier(); } }, h('b', v.label), h('small', k === 'core' ? 'Gets most of your time' : k === 'secondary' ? 'Matters, but not first' : 'Keep it ticking over'))));
  };
  const makeHours = () => stepper(g.hours, { min: 0.5, max: 40, step: 0.5, unit: 'h', onChange: (v) => { g.hours = v; } });
  hours.el = makeHours();
  drawTier();
  const sw = h('div.swatches');
  const drawSw = () => sw.replaceChildren(...[1, 2, 3, 4, 5, 6, 7, 8].map((c) => h(`button.swatch${g.color === c ? '.on' : ''}`, { type: 'button', 'aria-label': `Color ${c}`, style: { '--c': `var(--g${c})` }, onclick: () => { g.color = c; drawSw(); } })));
  drawSw();
  const msBox = h('div');
  const drawMs = () => {
    msBox.replaceChildren(...g.milestones.map((m) => h('div.ms',
      h('input', { type: 'text', value: m.title, placeholder: 'Milestone', oninput: (e) => { m.title = e.target.value; } }),
      h('input', { type: 'date', value: m.due || '', onchange: (e) => { m.due = e.target.value || null; } }),
      h('button.icon-btn', { type: 'button', 'aria-label': 'Remove milestone', onclick: () => { g.milestones = g.milestones.filter((x) => x !== m); drawMs(); } }, icon('x', 16)))),
    h('button.btn.sm.ghost', { type: 'button', onclick: () => { g.milestones.push({ id: uid(), title: '', due: null, done: false, doneAt: null }); drawMs(); msBox.querySelector('.ms:last-of-type input')?.focus(); } }, icon('plus', 14), 'Add milestone'));
  };
  drawMs();
  modal({
    title: goal ? 'Edit goal' : 'New goal',
    size: 'lg',
    body: h('div.stack', field('Goal', title), field('Why it matters', why), field('Priority', tierBox), h('div.grid2', field('Hours per week', hours.el, 'Be honest. You can change it any time.'), field('Color', sw)), field('Milestones', msBox, 'Two or three dated milestones make the plan far stronger.')),
    actions: [
      goal && { label: 'Delete', kind: 'danger', icon: 'trash', onClick: async () => { if (await confirmBox(`Delete "${goal.title}"? Linked tasks stay but lose their goal.`)) { A.deleteGoal(goal.id); toast('Goal deleted'); } else return false; } },
      { label: 'Cancel' },
      { label: goal ? 'Save changes' : 'Add goal', kind: 'primary', onClick: () => {
        if (!title.value.trim()) { title.focus(); return false; }
        const patch = { title: title.value.trim(), why: why.value.trim(), tier: g.tier, hours: g.hours, color: g.color, milestones: g.milestones.filter((m) => m.title.trim()).map((m) => ({ ...m, title: m.title.trim() })) };
        if (goal) A.updateGoal(goal.id, patch);
        else A.addGoal(patch);
      } },
    ].filter(Boolean),
  });
}

export function openSeasonModal(edit) {
  const s = store.state;
  const cur = edit ? activeSeason(s) : null;
  const name = h('input', { type: 'text', value: cur ? cur.name : '', placeholder: 'Season name, like "Honours prep"' });
  const start = h('input', { type: 'date', value: cur ? cur.start : today() });
  const days = { v: cur ? diffDays(cur.start, cur.end) + 1 : 90 };
  const intent = h('textarea', { placeholder: 'What does a great next three months look like?', value: cur ? cur.intention : '' });
  const prev = s.activeSeason ? seasonGoals(s) : [];
  const carry = new Set(prev.filter((g) => (g.milestones || []).some((m) => !m.done) || g.tier === 'core').map((g) => g.id));
  const carryBox = !edit && prev.length ? field('Carry goals into the new season', h('div.stack.sm', ...prev.map((g) => h('label.row', { style: 'gap:10px' }, h('input', { type: 'checkbox', checked: carry.has(g.id), onchange: (e) => (e.target.checked ? carry.add(g.id) : carry.delete(g.id)) }), h('i.dot', { style: { '--c': goalColor(g) } }), g.title))), 'Unfinished milestones come with them.') : null;
  modal({
    title: edit ? 'Edit season' : 'Start a season',
    body: h('div.stack', field('Name', name), h('div.grid2', field('Starts', start), field('Length', stepper(days.v, { min: 14, max: 180, step: 7, unit: ' days', onChange: (v) => { days.v = v; } }))), field('Intention', intent), carryBox),
    actions: [{ label: 'Cancel' }, { label: edit ? 'Save' : 'Begin season', kind: 'primary', onClick: () => {
      if (!name.value.trim()) { name.focus(); return false; }
      if (edit) A.updateSeason(cur.id, { name: name.value.trim(), start: start.value, end: addDays(start.value, days.v - 1), intention: intent.value });
      else { A.createSeason({ name: name.value.trim(), start: start.value, days: days.v, intention: intent.value, carry: [...carry] }); toast('New season started'); }
    } }],
  });
}

function openGoalDetail(goalId) {
  const g = goalById(store.state, goalId);
  if (!g) return;
  const body = h('div.stack');
  const draw = () => {
    const s = store.state;
    const goal = goalById(s, goalId);
    if (!goal) return;
    const tr = goalTrajectory(s, goal);
    body.replaceChildren(
      h('div.row.wrap', pill(tr.label, tr.tone), pill(TIERS[goal.tier].label), pill(`${goal.hours}h per week`), goal.why && h('span.muted', `“${goal.why}”`)),
      h('p.muted', tr.reasons.join(' ')),
      h('div.grid3',
        h('div.stat', h('span.num', fmtHours(tr.invested)), h('span.lbl', `of about ${fmtHours(tr.expected)} expected`)),
        h('div.stat', h('span.num', `${goal.milestones.filter((m) => m.done).length}/${goal.milestones.length}`), h('span.lbl', 'milestones done')),
        h('div.stat', h('span.num', s.tasks.filter((t) => t.goalId === goal.id && !t.done).length), h('span.lbl', 'open tasks'))),
      h('div', h('b', 'Milestones'), h('div', { style: 'margin-top:6px' }, goal.milestones.length ? goal.milestones.map((m) => h(`div.ms${m.done ? '.done' : ''}`,
        h('input.check', { type: 'checkbox', checked: m.done, style: { '--c': goalColor(goal) }, onchange: (e) => { if (A.toggleMilestone(goal.id, m.id)) { celebrateAt(e.target); toast('Milestone reached'); } } }),
        h('input', { type: 'text', value: m.title, onchange: (e) => A.updateMilestone(goal.id, m.id, { title: e.target.value }, { silent: true }) }),
        h('input', { type: 'date', value: m.due || '', onchange: (e) => A.updateMilestone(goal.id, m.id, { due: e.target.value || null }, { silent: true }) }),
        h('button.icon-btn', { type: 'button', 'aria-label': 'Delete milestone', onclick: () => { A.deleteMilestone(goal.id, m.id); draw(); } }, icon('x', 15)))) : h('p.faint', 'No milestones yet.'),
        h('button.btn.sm.ghost', { type: 'button', onclick: () => { const t = h('input', { type: 'text', placeholder: 'Milestone title', 'aria-label': 'Milestone title' }); const row = h('div.row', { style: 'margin-top:6px' }, t, h('button.btn.sm.primary', { type: 'button', onclick: () => { if (t.value.trim()) { A.addMilestone(goal.id, t.value.trim()); draw(); } } }, 'Add')); t.addEventListener('keydown', (e) => e.key === 'Enter' && row.lastChild.click()); body.querySelector('.ms-add')?.replaceWith(row); setTimeout(() => t.focus(), 10); } }, icon('plus', 14), 'Add milestone'), h('div.ms-add'))),
      h('div', h('b', 'Open tasks'), h('div', { style: 'margin-top:6px' }, ...(s.tasks.filter((t) => t.goalId === goal.id && !t.done).slice(0, 8).map((t) => taskRow(t, { compact: true }))), !s.tasks.some((t) => t.goalId === goal.id && !t.done) && h('p.faint', 'No open tasks. Add one so the next step is obvious.'))));
  };
  draw();
  modal({ title: g.title, size: 'lg', body, actions: [{ label: 'Add task', icon: 'plus', onClick: () => { setTimeout(() => openTaskModal(null, { goalId: g.id }), 120); } }, { label: 'Edit goal', icon: 'edit', onClick: () => { setTimeout(() => openGoalModal(goalById(store.state, goalId)), 120); } }, { label: 'Done', kind: 'primary' }] });
}

function goalCard(goal) {
  const s = store.state;
  const tr = goalTrajectory(s, goal);
  const ms = goal.milestones;
  const doneMs = ms.filter((m) => m.done).length;
  const next = ms.filter((m) => !m.done).sort((a, b) => (a.due || '9999').localeCompare(b.due || '9999'))[0];
  const ws = weekStartOf(today());
  const inv = (investedByGoal(s, ws, addDays(ws, 6))[goal.id] || 0) / 60;
  const pl = (plannedByGoal(s, ws, addDays(ws, 6))[goal.id] || 0) / 60;
  return h('button.goal-card', { type: 'button', style: { '--c': goalColor(goal) }, onclick: () => openGoalDetail(goal.id) },
    h('div.goal-top', h('div', h('h4', goal.title), goal.why && h('p.faint', { style: 'font-size:13px' }, goal.why)), pill(tr.label, tr.tone)),
    h('div', { style: 'margin-top:16px' }, h('div.row', { style: 'justify-content:space-between;font-size:13px;margin-bottom:6px' }, h('span.muted', 'This week'), h('span', `${inv.toFixed(1)}h done · ${pl.toFixed(1)}h planned · ${goal.hours}h target`)), h('div.bar', { style: { '--c': goalColor(goal) } }, h('i', { style: { width: `${Math.min(100, (inv / Math.max(goal.hours, 0.5)) * 100)}%` } }))),
    h('div.goal-foot', h('span', ms.length ? `${doneMs} of ${ms.length} milestones` : 'No milestones yet'), next && h('span', `Next: ${next.title.length > 22 ? next.title.slice(0, 21) + '…' : next.title}${next.due ? ' · ' + dayMonth(next.due) : ''}`)));
}

export function render(root) {
  const s = store.state;
  const page = h('div.page');
  root.append(page);
  const season = activeSeason(s);

  if (!season) {
    page.append(h('div.page-head', h('div', h('h1', 'Goals'), h('p.sub', 'Plan in seasons of about 90 days, long enough for real progress and short enough to stay honest.'))), h('div.card', emptyState('goals', 'Start your first season', 'A season holds a handful of goals, each with weekly hours and milestones.', { label: 'Start a season', run: () => openSeasonModal() })));
    return;
  }
  const prog = seasonProgress(season);
  const goals = seasonGoals(s);
  const targets = sum(goals, (g) => g.hours);
  const cap = weeklyCapacityHours(s, weekStartOf(today()));

  page.append(h('div.page-head', h('div', h('h1', 'Goals'), h('p.sub', 'What deserves your attention this season.')), h('div.head-actions', h('button.btn', { type: 'button', onclick: () => openSeasonModal() }, icon('sprout', 16), 'New season'), h('button.btn.primary', { type: 'button', onclick: () => openGoalModal() }, icon('plus', 16), 'New goal'))));

  page.append(h('div.season-card',
    ring(prog.pct, { size: 108, stroke: 9, center: `${Math.round(prog.pct * 100)}%`, sub: 'elapsed' }),
    h('div', { style: 'flex:1;min-width:240px' },
      h('div.row', h('h2', season.name), h('button.icon-btn', { type: 'button', 'aria-label': 'Edit season', onclick: () => openSeasonModal(true) }, icon('edit', 16))),
      h('p.muted', `${rangeLabel(season.start, season.end)}. Week ${prog.week} of ${prog.weeks}, ${plural(prog.remaining, 'day')} left.`),
      season.intention && h('p', { style: 'margin-top:10px;max-width:560px' }, season.intention)),
    h('div.stat', h('span.num', `${targets}h`), h('span.lbl', `weekly target, about ${cap.toFixed(0)}h realistic`))));

  if (!goals.length) {
    page.append(h('div.card', emptyState('target', 'No goals in this season yet', 'Pick one to three core goals, then a few secondary ones. Fewer, clearer goals beat a long wish list.', { label: 'Add a goal', run: () => openGoalModal() })));
    return;
  }
  Object.entries(TIERS).forEach(([k, t]) => {
    const list = goals.filter((g) => g.tier === k);
    if (!list.length) return;
    page.append(h('div.tier-label', t.label, h('small', `${sum(list, (g) => g.hours)}h per week`)), h('div.goal-grid', ...list.map(goalCard)));
  });
}
