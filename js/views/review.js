// Weekly review: what happened, how each goal is trending, and what to change.

import { h, today, addDays, weekStartOf, rangeLabel, fmtHours, fmtDur, tsToYmd, sum, DAYS, dow, diffDays, plural, parseYmd } from '../util.js';
import { icon } from '../icons.js';
import { store } from '../store.js';
import { A } from '../actions.js';
import { nav } from '../nav.js';
import { activeSeason, seasonProgress, seasonGoals, goalColor, goalTrajectory, plannedByGoal, investedByGoal, blocksFor, rangeDates, TIERS, qualityLabel, streak } from '../engine.js';
import { toast, pill, field, emptyState, segmented } from '../ui.js';
import { bars } from '../charts.js';
import { gotoWeek } from './planner.js';
import { openSeasonModal } from './goals.js';

let offset = 0;

function weekData(s, ws) {
  const we = addDays(ws, 6);
  const sessions = s.sessions.filter((x) => { const d = tsToYmd(x.start); return d >= ws && d <= we; });
  const tasksDone = s.tasks.filter((t) => t.done && t.doneAt && tsToYmd(t.doneAt) >= ws && tsToYmd(t.doneAt) <= we);
  let planned = 0;
  let done = 0;
  rangeDates(ws, we).filter((d) => d <= today()).forEach((d) => blocksFor(s, d).filter((b) => b.kind !== 'event' && b.goalId).forEach((b) => { planned++; if (b.done) done++; }));
  const milestones = [];
  s.goals.forEach((g) => (g.milestones || []).forEach((m) => { if (m.done && m.doneAt && tsToYmd(m.doneAt) >= ws && tsToYmd(m.doneAt) <= we) milestones.push({ goal: g, m }); }));
  const daily = rangeDates(ws, we).map((d) => ({ label: DAYS[dow(d)], value: sum(sessions.filter((x) => tsToYmd(x.start) === d), (x) => x.actualMin), today: d === today() }));
  return { we, sessions, tasksDone, planned, done, milestones, daily, focusMin: sum(sessions, (x) => x.actualMin), avgQ: sessions.length ? Math.round(sum(sessions, (x) => x.quality) / sessions.length) : null };
}

function advice(s, ws, data) {
  const out = [];
  const inv = investedByGoal(s, ws, addDays(ws, 6));
  seasonGoals(s).forEach((g) => {
    const got = (inv[g.id] || 0) / 60;
    if (g.hours > 0 && got < g.hours * 0.6) out.push({ tone: g.tier === 'core' ? 'bad' : 'warn', text: `${g.title} got ${got.toFixed(1)}h of ${g.hours}h. ${g.tier === 'core' ? 'It is a core goal, so protect its blocks first next week.' : 'Either shrink its weekly target or give it a fixed slot.'}` });
    else if (g.tier !== 'core' && g.hours > 0 && got > g.hours * 1.4) out.push({ tone: 'info', text: `${g.title} took ${got.toFixed(1)}h against ${g.hours}h. Check it is not crowding out a bigger goal.` });
  });
  if (data.planned && data.done / data.planned < 0.6) out.push({ tone: 'warn', text: `You finished ${data.done} of ${data.planned} planned blocks. Plan fewer, shorter blocks next week and leave a buffer each day.` });
  if (data.avgQ !== null && data.avgQ < 60) out.push({ tone: 'warn', text: `Focus quality averaged ${data.avgQ}. Try shorter sessions, or switch on a background sound.` });
  if (!out.length) out.push({ tone: 'win', text: 'Hours, blocks and focus all held up this week. Keep the same shape next week.' });
  return out;
}

export function render(root) {
  const s = store.state;
  const page = h('div.page');
  root.append(page);
  const season = activeSeason(s);
  const ws = addDays(weekStartOf(today()), offset * 7);
  const data = weekData(s, ws);
  const isCurrent = offset === 0;
  const saved = s.reviews[ws] || {};
  const redraw = () => { root.replaceChildren(); render(root); };

  page.append(h('div.page-head',
    h('div', h('h1', 'Weekly review'), h('p.sub', `${rangeLabel(ws, data.we)}${isCurrent ? ', this week' : ''}`)),
    h('div.head-actions', h('button.icon-btn', { type: 'button', 'aria-label': 'Earlier week', onclick: () => { offset -= 1; redraw(); } }, icon('left', 18)), h('button.btn.sm', { type: 'button', onclick: () => { offset = 0; redraw(); } }, 'This week'), h('button.icon-btn', { type: 'button', 'aria-label': 'Later week', disabled: offset >= 0, onclick: () => { offset += 1; redraw(); } }, icon('right', 18)))));

  if (season) {
    const prog = seasonProgress(season);
    if (prog.remaining <= 10) page.append(h('div.signal.info', { style: 'margin-bottom:20px' }, h('div.sig-ico', icon('sprout', 17)), h('div', h('h4', prog.remaining > 0 ? `${season.name} ends in ${plural(prog.remaining, 'day')}` : `${season.name} has ended`), h('p', 'Look at what you finished, decide what carries over, and start the next season with fresh goals.'), h('button.btn.sm.primary', { type: 'button', onclick: () => openSeasonModal() }, 'Plan the next season'))));
  }

  const left = h('div.stack');
  const right = h('div.stack');
  page.append(h('div.cols', left, right));

  left.append(h('div.card', h('div.grid3', { style: 'margin-bottom:18px' },
    h('div.stat', h('span.num', fmtHours(data.focusMin) || '0h'), h('span.lbl', `focused over ${plural(data.sessions.length, 'session')}`)),
    h('div.stat', h('span.num', data.planned ? `${data.done}/${data.planned}` : '0'), h('span.lbl', 'goal blocks finished')),
    h('div.stat', h('span.num', data.tasksDone.length), h('span.lbl', 'tasks completed'))),
    bars(data.daily, { hgt: 140 }),
    data.avgQ !== null && h('p.muted', { style: 'margin-top:10px' }, `Average focus quality was ${data.avgQ}, which reads as ${qualityLabel(data.avgQ).toLowerCase()}.`)));

  // Goals
  const goals = seasonGoals(s);
  if (goals.length) {
    const inv = investedByGoal(s, ws, data.we);
    const pl = plannedByGoal(s, ws, data.we);
    left.append(h('div.card', h('div.card-head', h('h3', 'Goal by goal')), h('div.stack', goals.slice().sort((a, b) => TIERS[a.tier].order - TIERS[b.tier].order).map((g) => {
      const tr = goalTrajectory(s, g, isCurrent ? today() : data.we < season.end ? data.we : season.end);
      const got = (inv[g.id] || 0) / 60;
      const planned = (pl[g.id] || 0) / 60;
      return h('div', h('div.row', { style: 'justify-content:space-between;margin-bottom:6px' }, h('span.row', { style: 'gap:8px' }, h('i.dot', { style: { '--c': goalColor(g) } }), h('b', g.title)), h('span.row', h('span.faint', `${got.toFixed(1)}h of ${g.hours}h`), pill(tr.label, tr.tone))),
        h('div.bar.thick', { style: { '--c': goalColor(g) } }, h('i', { style: { width: `${Math.min(100, (got / Math.max(g.hours, 0.5)) * 100)}%` } })),
        h('p.faint', { style: 'font-size:13px;margin-top:6px' }, tr.reasons[0]));
    }))));
  }

  if (data.milestones.length || data.tasksDone.length) {
    left.append(h('div.card', h('div.card-head', h('h3', 'What you got done')),
      data.milestones.map((x) => h('div.task', h('i.dot', { style: { '--c': goalColor(x.goal) } }), icon('flag', 15), h('span.title', `Milestone: ${x.m.title}`), h('span.meta', x.goal.title))),
      data.tasksDone.slice(0, 12).map((t) => h('div.task.done', icon('check', 15), h('span.title', { style: 'text-decoration:none;color:var(--text-2)' }, t.title))),
      data.tasksDone.length > 12 && h('p.faint', { style: 'padding:8px 12px' }, `and ${data.tasksDone.length - 12} more`)));
  }

  // Reflection
  const area = (key, label, ph) => field(label, h('textarea', { value: saved[key] || '', placeholder: ph, style: 'min-height:70px', oninput: (e) => { store.update((x) => { x.reviews[ws] = { ...(x.reviews[ws] || {}), [key]: e.target.value }; }, { silent: true }); } }));
  left.append(h('div.card', h('div.card-head', h('h3', 'Reflect'), saved.done && pill('Review complete', 'ok')), h('div.stack', area('well', 'What went well', 'Wins, habits that held, things you are proud of'), area('didnt', 'What did not happen', 'Be honest, then be kind'), area('change', 'What will you change next week', 'One or two specific changes beat a long list'), h('div.row', h('button.btn.primary', { type: 'button', onclick: () => { store.update((x) => { x.reviews[ws] = { ...(x.reviews[ws] || {}), done: true, doneAt: Date.now() }; }); toast('Review saved'); } }, icon('check', 16), saved.done ? 'Update review' : 'Complete review'), h('button.btn', { type: 'button', onclick: () => { gotoWeek(addDays(weekStartOf(today()), isCurrent ? 7 : 7)); nav.go('planner', 'autoplan'); } }, icon('wand', 16), 'Plan next week')))));

  // Advice
  right.append(h('div.card', h('div.card-head', h('h3', 'What the numbers suggest')), h('div.stack.sm', advice(s, ws, data).map((a) => h(`div.signal.${a.tone}`, h('div.sig-ico', icon(a.tone === 'win' ? 'flame' : a.tone === 'info' ? 'bulb' : 'flag', 17)), h('p', { style: 'color:var(--text)' }, a.text))))));
  right.append(h('div.card', h('div.card-head', h('h3', 'Streak')), h('div.stat', h('span.num', streak(s)), h('span.lbl', 'days in a row with 25+ minutes of focus'))));
  if (!goals.length) right.append(h('div.card', emptyState('goals', 'Set goals first', 'Reviews get useful once you have goals with weekly hours.', { label: 'Go to goals', run: () => nav.go('goals') })));
}
