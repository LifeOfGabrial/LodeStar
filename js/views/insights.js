// Insights: Plan Strength, Compass, goal trajectory, focus patterns and energy.

import { h, today, addDays, fmtHours, fmtDur, tsToYmd, tsToMins, sum, DAYS, dow, weekStartOf, shortDate, plural } from '../util.js';
import { icon } from '../icons.js';
import { store } from '../store.js';
import { nav } from '../nav.js';
import { planStrength, compass, seasonGoals, goalColor, goalTrajectory, focusMatrix, hourStats, energyByGoal, streak, dayFocusMinutes, investedByGoal, activeSeason, seasonProgress, qualityLabel } from '../engine.js';
import { gauge, radar, donut, heat, calHeat, trend, bars } from '../charts.js';
import { pill, emptyState, segmented } from '../ui.js';

let tab = 'overview';

function overview(box) {
  const s = store.state;
  const ps = planStrength(s);
  const cp = compass(s, 14);
  const goals = seasonGoals(s);
  if (!goals.length) {
    box.append(h('div.card', emptyState('goals', 'Nothing to measure yet', 'Add goals with weekly hours and Plan Strength will tell you how realistic the plan is.', { label: 'Add goals', run: () => nav.go('goals') })));
    return;
  }
  const tone = ps.score >= 65 ? 'var(--ok)' : ps.score >= 40 ? 'var(--warn)' : 'var(--bad)';
  box.append(h('div.cols.even',
    h('div.card',
      h('div.card-head', h('h3', 'Plan Strength'), pill(ps.label, ps.score >= 65 ? 'ok' : ps.score >= 40 ? 'warn' : 'bad')),
      h('p.muted', 'How well your goals, hours and calendar fit together.'),
      h('div.score-hero', { style: 'margin-top:14px' }, gauge(ps.score, { color: tone }), h('div.big', ps.score)),
      h('div', { style: 'margin-top:12px' }, ps.parts.map((p) => h('div.part',
        h('span', p.label),
        h('div.bar', { style: { '--c': p.score / p.max >= 0.7 ? 'var(--ok)' : p.score / p.max >= 0.4 ? 'var(--warn)' : 'var(--bad)' } }, h('i', { style: { width: `${(p.score / p.max) * 100}%` } })),
        h('span.faint', { style: 'text-align:right' }, `${Math.round(p.score)}/${p.max}`),
        h('small', p.tip))))),
    h('div.card',
      h('div.card-head', h('h3', 'Compass'), cp.alignment !== null && pill(`${cp.alignment}% aligned`, cp.alignment >= 75 ? 'ok' : cp.alignment >= 55 ? 'warn' : 'bad')),
      h('p.muted', `Where your time went over the last ${cp.days} days, compared with what you intended.`),
      cp.totalActual === 0 ? emptyState('compass', 'No time logged yet', 'Finish a focus session or tick off a goal block and your real split will show up here.') : h('div', { style: 'margin-top:8px' },
        h('div.row', { style: 'justify-content:center' }, radar(cp.rows) || ''),
        h('div.legend', { style: 'justify-content:center;margin:6px 0 14px' }, h('span', h('i'), 'Actual'), h('span', h('i.dash'), 'Intended')),
        cp.rows.map((r) => h('div.gap-row', h('span.row', { style: 'gap:8px' }, h('i.dot', { style: { '--c': goalColor(r.goal) } }), r.goal.title),
          h('div.dual', { style: { '--c': goalColor(r.goal) } }, h('i', { style: { width: `${Math.min(100, r.actual * 100)}%` } }), h('b', { style: { left: `${Math.min(99, r.intended * 100)}%` }, title: 'Intended share' })),
          h('span.faint', { style: 'text-align:right' }, `${Math.round(r.actual * 100)}% vs ${Math.round(r.intended * 100)}%`))),
        cp.neglected && h('p.muted', { style: 'margin-top:12px' }, `${cp.neglected.goal.title} is getting ${Math.round(Math.abs(cp.neglected.gap) * 100)} points less of your time than you meant it to.`)))));
}

function trajectory(box) {
  const s = store.state;
  const goals = seasonGoals(s);
  const season = activeSeason(s);
  if (!goals.length || !season) { box.append(h('div.card', emptyState('target', 'No goals to track', 'Goals in your active season show their trajectory here.'))); return; }
  const prog = seasonProgress(season);
  box.append(h('div.card', h('div.row', h('b', season.name), h('span.muted', `Week ${prog.week} of ${prog.weeks}, ${plural(prog.remaining, 'day')} left`), h('div.spacer')), h('div.bar.thick', { style: { marginTop: '12px' } }, h('i', { style: { width: `${prog.pct * 100}%` } }))));
  const grid = h('div.stack');
  goals.forEach((g) => {
    const tr = goalTrajectory(s, g);
    const done = g.milestones.filter((m) => m.done).length;
    grid.append(h('div.card', h('div.card-head', h('div.row', h('i.dot', { style: { '--c': goalColor(g) } }), h('h3', g.title)), pill(tr.label, tr.tone)),
      h('div.grid3',
        h('div.stat', h('span.num', fmtHours(tr.invested)), h('span.lbl', `of ${fmtHours(tr.expected)} expected so far`)),
        h('div.stat', h('span.num', `${Math.round(Math.min(tr.ratio, 9.99) * 100)}%`), h('span.lbl', 'pace against plan')),
        h('div.stat', h('span.num', g.milestones.length ? `${done}/${g.milestones.length}` : '0'), h('span.lbl', 'milestones'))),
      h('div.bar', { style: { '--c': goalColor(g), marginTop: '14px' } }, h('i', { style: { width: `${Math.min(100, tr.ratio * 100)}%` } })),
      h('p.muted', { style: 'margin-top:10px' }, tr.reasons.join(' '))));
  });
  box.append(grid);
}

function focusTab(box) {
  const s = store.state;
  const since = addDays(today(), -29);
  const recent = s.sessions.filter((x) => tsToYmd(x.start) >= since);
  if (!s.sessions.length) { box.append(h('div.card', emptyState('focus', 'No focus sessions yet', 'Run a few sessions and this page fills with patterns, like your best hour and how your attention holds up.', { label: 'Start focusing', run: () => nav.go('focus') }))); return; }
  const total = sum(recent, (x) => x.actualMin);
  const avgQ = recent.length ? Math.round(sum(recent, (x) => x.quality) / recent.length) : 0;
  box.append(h('div.card', h('div.grid3', { style: 'grid-template-columns:repeat(4,1fr)' },
    h('div.stat', h('span.num', fmtHours(total)), h('span.lbl', 'focused, last 30 days')),
    h('div.stat', h('span.num', recent.length), h('span.lbl', 'sessions')),
    h('div.stat', h('span.num', avgQ), h('span.lbl', `avg quality, ${qualityLabel(avgQ).toLowerCase()}`)),
    h('div.stat', h('span.num', streak(s)), h('span.lbl', 'day streak')))));

  const week = Array.from({ length: 7 }, (_, i) => { const d = addDays(today(), i - 6); return { label: DAYS[dow(d)], value: dayFocusMinutes(s, d), today: d === today() }; });
  const byDate = {};
  s.sessions.forEach((x) => { const d = tsToYmd(x.start); byDate[d] = (byDate[d] || 0) + x.actualMin; });
  box.append(h('div.cols.even',
    h('div.card', h('h3', 'Last 7 days'), h('p.muted', { style: 'margin-bottom:10px' }, 'Minutes of focus per day'), bars(week, { hgt: 150 })),
    h('div.card', h('h3', 'Time by goal'), h('p.muted', { style: 'margin-bottom:10px' }, 'Last 14 days'), (() => {
      const inv = investedByGoal(s, addDays(today(), -13), today());
      const goals = seasonGoals(s).filter((g) => inv[g.id] > 0);
      const t = sum(goals, (g) => inv[g.id]);
      if (!goals.length) return h('p.faint', 'Link sessions to goals to see the split.');
      return h('div.row.wrap', { style: 'gap:24px' }, donut(goals.map((g) => ({ label: g.title, value: inv[g.id], color: goalColor(g), display: fmtHours(inv[g.id]) })), { center: fmtHours(t), sub: 'total' }), h('div.stack.sm', goals.map((g) => h('div.row', { style: 'gap:8px' }, h('i.dot', { style: { '--c': goalColor(g) } }), h('span', g.title), h('span.faint', fmtHours(inv[g.id]))))));
    })())));

  box.append(h('div.card', h('h3', 'When you focus'), h('p.muted', { style: 'margin-bottom:12px' }, 'Minutes by weekday and hour, last 60 days. Brighter means more.'), heat(focusMatrix(s), { weekStart: s.settings.weekStart })));
  box.append(h('div.card', h('h3', 'Consistency'), h('p.muted', { style: 'margin-bottom:12px' }, 'Every square is a day. Brighter means more focus.'), calHeat(byDate, today(), 20, s.settings.weekStart)));

  const hs = hourStats(s).filter((r) => r.n >= 2).sort((a, b) => b.avgQ - a.avgQ).slice(0, 3);
  const last = s.sessions.slice(-24).map((x) => ({ v: x.quality, label: `${shortDate(tsToYmd(x.start))} ${String(Math.floor(tsToMins(x.start) / 60)).padStart(2, '0')}:00` }));
  box.append(h('div.cols.even',
    h('div.card', h('h3', 'Your best hours'), hs.length ? h('div.stack.sm', { style: 'margin-top:12px' }, hs.map((r) => h('div.row', h('b', { style: 'width:60px' }, `${String(r.hour).padStart(2, '0')}:00`), h('div.bar.thick', { style: { flex: 1 } }, h('i', { style: { width: `${r.avgQ}%` } })), h('span.faint', `${Math.round(r.avgQ)} · ${r.n} sessions`)))) : h('p.faint', { style: 'margin-top:8px' }, 'Needs a couple of sessions in the same hour to spot a pattern.')),
    h('div.card', h('h3', 'Focus quality trend'), h('p.muted', { style: 'margin-bottom:8px' }, 'Your last sessions, newest on the right'), trend(last) || h('p.faint', 'Needs at least two sessions.'))));
}

function energyTab(box) {
  const s = store.state;
  const { rows, base } = energyByGoal(s);
  const rated = s.sessions.filter((x) => x.energy).length;
  if (rated < 3) {
    box.append(h('div.card', emptyState('zap', 'Rate a few sessions to unlock this', `After each focus session you can say how you feel, from drained to energised. You have rated ${rated} so far, and three are enough to start.`, { label: 'Go focus', run: () => nav.go('focus') })));
    return;
  }
  box.append(h('div.card', h('div.card-head', h('h3', 'What gives you energy'), h('span.faint', `Your average is ${base.toFixed(1)} out of 5`)),
    rows.length ? h('div.stack', rows.sort((a, b) => b.avg - a.avg).map((r) => {
      const diff = r.avg - base;
      return h('div.gap-row', h('span.row', { style: 'gap:8px' }, h('i.dot', { style: { '--c': goalColor(r.goal) } }), r.goal.title),
        h('div.bar.thick', { style: { '--c': goalColor(r.goal) } }, h('i', { style: { width: `${(r.avg / 5) * 100}%` } })),
        h('span', { style: `text-align:right;font-weight:650;color:${diff > 0.3 ? 'var(--ok)' : diff < -0.3 ? 'var(--bad)' : 'var(--text-2)'}` }, diff > 0.3 ? 'Energising' : diff < -0.3 ? 'Draining' : 'Neutral'));
    })) : h('p.muted', 'Link sessions to goals and rate them, and each goal gets its own energy score.')));
  const hrs = hourStats(s).filter((r) => r.en >= 1);
  if (hrs.length) {
    box.append(h('div.card', h('h3', 'Energy through the day'), h('p.muted', { style: 'margin-bottom:12px' }, 'Average rating by the hour a session started'), h('div.stack.sm', hrs.map((r) => h('div.row', h('b', { style: 'width:60px' }, `${String(r.hour).padStart(2, '0')}:00`), h('div.bar.thick', { style: { flex: 1, '--c': 'var(--accent)' } }, h('i', { style: { width: `${(r.avgEnergy / 5) * 100}%` } })), h('span.faint', { style: 'width:72px;text-align:right' }, `${r.avgEnergy.toFixed(1)} · ${r.en}×`))))));
  }
  const ds = s.ritual;
  const moods = Object.keys(ds).filter((d) => ds[d].rating).sort().slice(-21).map((d) => ({ v: ds[d].rating, label: shortDate(d) }));
  if (moods.length > 2) box.append(h('div.card', h('h3', 'How your days felt'), h('p.muted', { style: 'margin-bottom:8px' }, 'Your evening rating, out of 5'), trend(moods, { min: 1, max: 5 })));
}

export function render(root) {
  const page = h('div.page');
  root.append(page);
  page.append(h('div.page-head', h('div', h('h1', 'Insights'), h('p.sub', 'See how your plan and your real time line up.'))));
  const tabs = h('div.tabs');
  [['overview', 'Overview'], ['trajectory', 'Trajectory'], ['focus', 'Focus'], ['energy', 'Energy']].forEach(([id, label]) => tabs.append(h(`button${tab === id ? '.on' : ''}`, { type: 'button', onclick: () => { tab = id; root.replaceChildren(); render(root); } }, label)));
  const body = h('div.stack', { style: 'gap:20px' });
  page.append(tabs, body);
  ({ overview, trajectory, focus: focusTab, energy: energyTab })[tab](body);
}
