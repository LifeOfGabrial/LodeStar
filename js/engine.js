// The planning brain: trajectory, plan strength, compass, auto planner, quick add parser, signals.
// Everything here is plain rules, so an AI coach can be layered on top later.

import { addDays, clamp, diffDays, dow, parseYmd, slug, sum, today, tsToMins, tsToYmd, ymd, weekStartOf, DAYS, nowMins, uid } from './util.js';

export const TIERS = {
  core: { label: 'Core focus', short: 'Core', order: 0, hours: 8, chunk: 90 },
  secondary: { label: 'Secondary focus', short: 'Secondary', order: 1, hours: 4, chunk: 60 },
  support: { label: 'Support area', short: 'Support', order: 2, hours: 2, chunk: 45 },
};

export const goalColor = (g) => `var(--g${(g && g.color) || 1})`;

export const activeSeason = (s) => s.seasons.find((x) => x.id === s.activeSeason) || null;
export const seasonGoals = (s, id = s.activeSeason) => s.goals.filter((g) => g.seasonId === id && !g.archived);
export const goalById = (s, id) => s.goals.find((g) => g.id === id) || null;
export const taskById = (s, id) => s.tasks.find((t) => t.id === id) || null;

export function seasonProgress(season, on = today()) {
  if (!season) return null;
  const total = diffDays(season.start, season.end) + 1;
  const elapsed = clamp(diffDays(season.start, on) + 1, 0, total);
  return { total, elapsed, remaining: total - elapsed, pct: elapsed / total, week: Math.ceil(Math.max(elapsed, 1) / 7), weeks: Math.ceil(total / 7) };
}

// Calendar helpers

export function routineBlocksFor(s, date) {
  const d = dow(date);
  return s.routines
    .filter((r) => r.days.includes(d) && !(r.skips || []).includes(date) && (!r.from || r.from <= date))
    .map((r) => ({
      id: `r:${r.id}:${date}`,
      routineId: r.id,
      date,
      start: r.start,
      dur: r.dur,
      goalId: r.goalId || null,
      title: r.title,
      kind: 'routine',
      done: !!s.routineDone[`${r.id}:${date}`],
    }));
}

export const externalFor = (s, date) => s.external.filter((e) => e.date === date).map((e) => ({ ...e, kind: 'event' }));

export function blocksFor(s, date) {
  const own = s.blocks.filter((b) => b.date === date).map((b) => ({ ...b, kind: 'work' }));
  return [...own, ...routineBlocksFor(s, date), ...externalFor(s, date)].sort((a, b) => a.start - b.start);
}

export function rangeDates(from, to) {
  const out = [];
  for (let d = from; d <= to; d = addDays(d, 1)) out.push(d);
  return out;
}

// Minutes planned per goal between two dates (inclusive). Includes routines linked to a goal.
export function plannedByGoal(s, from, to) {
  const m = {};
  for (const d of rangeDates(from, to)) {
    for (const b of blocksFor(s, d)) {
      if (b.kind === 'event' || !b.goalId) continue;
      m[b.goalId] = (m[b.goalId] || 0) + b.dur;
    }
  }
  return m;
}

// Minutes actually invested per goal: focus sessions, plus completed blocks with no session.
export function investedByGoal(s, from, to) {
  const m = {};
  const linked = new Set(s.sessions.filter((x) => x.blockId).map((x) => x.blockId));
  for (const x of s.sessions) {
    const d = tsToYmd(x.start);
    if (d >= from && d <= to && x.goalId) m[x.goalId] = (m[x.goalId] || 0) + x.actualMin;
  }
  for (const d of rangeDates(from, to)) {
    for (const b of blocksFor(s, d)) {
      if (!b.done || !b.goalId || b.kind === 'event') continue;
      if (linked.has(b.id)) continue;
      m[b.goalId] = (m[b.goalId] || 0) + b.dur;
    }
  }
  return m;
}

export function dayFocusMinutes(s, date) {
  return sum(
    s.sessions.filter((x) => tsToYmd(x.start) === date),
    (x) => x.actualMin
  );
}

export function streak(s, minMin = 25) {
  let d = today();
  if (dayFocusMinutes(s, d) < minMin) d = addDays(d, -1);
  let n = 0;
  while (dayFocusMinutes(s, d) >= minMin) {
    n++;
    d = addDays(d, -1);
  }
  return n;
}

// Awake window and free time

export function dayWindow(s) {
  const wake = s.settings.wake;
  const sleep = Math.min(s.settings.sleep, 1440);
  return { wake, sleep, awake: Math.max(0, sleep - wake) };
}

export function weeklyCapacityHours(s, weekStart) {
  const w = dayWindow(s);
  let free = 0;
  for (let i = 0; i < 7; i++) {
    const date = addDays(weekStart, i);
    const taken = sum(blocksFor(s, date).filter((b) => b.kind !== 'work' || !b.goalId), (b) => b.dur);
    free += Math.max(0, w.awake - 150 - taken);
  }
  return (free * 0.6) / 60;
}

// Goal trajectory

export const STATUS = {
  on: { label: 'On track', tone: 'ok' },
  adjust: { label: 'Needs adjusting', tone: 'warn' },
  risk: { label: 'At risk', tone: 'bad' },
  new: { label: 'Just starting', tone: 'info' },
  done: { label: 'Complete', tone: 'ok' },
};

export function goalTrajectory(s, goal, on = today()) {
  const season = s.seasons.find((x) => x.id === goal.seasonId);
  const prog = seasonProgress(season, on);
  const ms = goal.milestones || [];
  const doneMs = ms.filter((m) => m.done).length;
  const msFrac = ms.length ? doneMs / ms.length : null;
  const overdue = ms.filter((m) => !m.done && m.due && m.due < on).length;
  const from = season.start;
  const invested = (investedByGoal(s, from, on)[goal.id] || 0);
  const expected = goal.hours * 60 * (prog.elapsed / 7);
  const ratio = expected > 0 ? invested / expected : 1;
  const reasons = [];
  let status = 'on';

  if (ms.length && doneMs === ms.length) return { status: 'done', ...STATUS.done, ratio, invested, expected, msFrac, overdue, reasons: ['Every milestone is done.'], prog };
  if (prog.elapsed <= 5) return { status: 'new', ...STATUS.new, ratio, invested, expected, msFrac, overdue, reasons: ['The season just began, so there is not enough data yet.'], prog };

  if (goal.hours > 0 && ratio < 0.5) {
    status = 'risk';
    reasons.push(`Only ${Math.round(ratio * 100)}% of the planned hours so far.`);
  } else if (goal.hours > 0 && ratio < 0.8) {
    status = 'adjust';
    reasons.push(`Running at ${Math.round(ratio * 100)}% of planned hours.`);
  }
  if (overdue >= 1) {
    if (status === 'on') status = 'adjust';
    if (overdue >= 2 || status === 'adjust') status = 'risk';
    reasons.push(`${overdue} milestone${overdue > 1 ? 's are' : ' is'} past due.`);
  }
  if (msFrac !== null && prog.pct > 0.3 && msFrac < prog.pct - 0.4 && status !== 'risk') {
    status = 'risk';
    reasons.push('Milestones are well behind the calendar.');
  }
  if (goal.tier !== 'core' && goal.hours > 0 && ratio > 1.5) {
    if (status === 'on') status = 'adjust';
    reasons.push(`Taking ${Math.round(ratio * 100)}% of its planned time, which may be stealing from a bigger goal.`);
  }
  if (!reasons.length) reasons.push('Hours and milestones are keeping pace with the calendar.');
  return { status, ...STATUS[status], ratio, invested, expected, msFrac, overdue, reasons, prog };
}

// Plan strength, scored out of 100 from five parts.

export function planStrength(s) {
  const goals = seasonGoals(s);
  const parts = [];
  const empty = (key, label, max, tip) => parts.push({ key, label, score: 0, max, tip });
  if (!goals.length) {
    empty('clarity', 'Clarity', 20, 'Add your first goal and say why it matters.');
    empty('focus', 'Focus', 20, 'Pick one to three core goals.');
    empty('realism', 'Realism', 25, 'Give each goal weekly hours.');
    empty('scheduled', 'Scheduling', 20, 'Put the hours on your calendar.');
    empty('actions', 'Next actions', 15, 'Add a task for each goal.');
    return { score: 0, label: 'Not started', parts };
  }

  // Clarity
  const withWhy = goals.filter((g) => (g.why || '').trim().length > 3).length / goals.length;
  const ms2 = goals.filter((g) => (g.milestones || []).length >= 2).length / goals.length;
  const ms1 = goals.filter((g) => (g.milestones || []).length === 1).length / goals.length;
  const allMs = goals.flatMap((g) => g.milestones || []);
  const dated = allMs.length ? allMs.filter((m) => m.due).length / allMs.length : 0;
  const clarity = withWhy * 6 + (ms2 + ms1 * 0.5) * 8 + dated * 6;
  parts.push({
    key: 'clarity',
    label: 'Clarity',
    score: clarity,
    max: 20,
    tip: withWhy < 1 ? 'Write a one line reason for every goal.' : ms2 < 1 ? 'Give each goal at least two milestones.' : dated < 1 ? 'Put dates on your milestones.' : 'Every goal is clear and dated.',
  });

  // Focus
  const core = goals.filter((g) => g.tier === 'core').length;
  const n = goals.length;
  const coreScore = core === 0 ? 3 : core <= 3 ? 12 : Math.max(0, 12 - 3 * (core - 3));
  const countScore = n === 1 ? 5 : n <= 6 ? 8 : n <= 8 ? 4 : 0;
  parts.push({
    key: 'focus',
    label: 'Focus',
    score: coreScore + countScore,
    max: 20,
    tip: core === 0 ? 'Mark one to three goals as core.' : core > 3 ? 'More than three core goals splits your attention. Demote one.' : n > 6 ? 'Seven or more goals is a lot. Park the weakest.' : 'A healthy spread of priorities.',
  });

  // Realism
  const ws = weekStartOf(today());
  const targets = sum(goals, (g) => g.hours);
  const cap = Math.max(weeklyCapacityHours(s, ws), 1);
  const ratio = targets / cap;
  const realism = ratio >= 0.45 && ratio <= 0.95 ? 25 : ratio < 0.45 ? Math.max(6, 25 * (ratio / 0.45)) : Math.max(0, 25 - (ratio - 0.95) * 60);
  parts.push({
    key: 'realism',
    label: 'Realism',
    score: realism,
    max: 25,
    tip: ratio > 0.95 ? `You plan ${targets}h a week but realistically have about ${cap.toFixed(0)}h. Trim something.` : ratio < 0.45 ? `Your hours use only a fraction of the ${cap.toFixed(0)}h you realistically have. You can aim higher.` : `${targets}h planned against roughly ${cap.toFixed(0)}h of real capacity.`,
    detail: { targets, cap, ratio },
  });

  // Scheduling
  const planned = plannedByGoal(s, ws, addDays(ws, 6));
  const placed = sum(goals, (g) => Math.min(planned[g.id] || 0, g.hours * 60));
  const need = targets * 60;
  const schedRatio = need ? placed / need : 0;
  parts.push({
    key: 'scheduled',
    label: 'Scheduling',
    score: schedRatio * 20,
    max: 20,
    tip: schedRatio < 0.5 ? 'Most of this week is not on the calendar yet. Try Auto-plan.' : schedRatio < 1 ? 'Close. A few hours still need a slot.' : 'This week is fully scheduled.',
    detail: { placed: placed / 60, need: targets },
  });

  // Next actions
  const open = s.tasks.filter((t) => !t.done);
  const linkedOpen = open.filter((t) => t.goalId && goals.some((g) => g.id === t.goalId));
  const goalsWithTask = goals.filter((g) => linkedOpen.some((t) => t.goalId === g.id)).length / goals.length;
  const linkedShare = open.length ? linkedOpen.length / open.length : 0;
  parts.push({
    key: 'actions',
    label: 'Next actions',
    score: goalsWithTask * 9 + linkedShare * 6,
    max: 15,
    tip: goalsWithTask < 1 ? 'Some goals have no open task. Add a next action to each.' : linkedShare < 0.7 ? 'Link more tasks to goals so effort adds up.' : 'Every goal has a next step.',
  });

  const score = Math.round(sum(parts, (p) => p.score));
  const label = score < 40 ? 'Fragile' : score < 65 ? 'Developing' : score < 85 ? 'Solid' : 'Rock solid';
  return { score, label, parts: parts.map((p) => ({ ...p, score: Math.round(p.score * 10) / 10 })) };
}

// Compass is our own take: how closely your real time matches the share you intended.

export function compass(s, days = 14) {
  const goals = seasonGoals(s).filter((g) => g.hours > 0);
  const to = today();
  const from = addDays(to, -(days - 1));
  const inv = investedByGoal(s, from, to);
  const totalIntent = sum(goals, (g) => g.hours) || 1;
  const totalActual = sum(goals, (g) => inv[g.id] || 0);
  const rows = goals.map((g) => {
    const intended = g.hours / totalIntent;
    const actual = totalActual ? (inv[g.id] || 0) / totalActual : 0;
    return { goal: g, intended, actual, gap: actual - intended, minutes: inv[g.id] || 0 };
  });
  const alignment = totalActual > 0 ? Math.round(100 * (1 - 0.5 * sum(rows, (r) => Math.abs(r.intended - r.actual)))) : null;
  const sorted = [...rows].sort((a, b) => a.gap - b.gap);
  return { rows, alignment, neglected: sorted[0] && sorted[0].gap < -0.05 ? sorted[0] : null, over: sorted.at(-1) && sorted.at(-1).gap > 0.05 ? sorted.at(-1) : null, days, totalActual };
}

// Auto planner

const PEAKS = { morning: [480, 720], afternoon: [750, 1020], evening: [1050, 1260] };

export function suggestWeek(s, weekStart, opts = {}) {
  const goals = seasonGoals(s).filter((g) => g.hours > 0).sort((a, b) => TIERS[a.tier].order - TIERS[b.tier].order || b.hours - a.hours);
  const w = dayWindow(s);
  const peak = PEAKS[s.settings.peak] || PEAKS.morning;
  const dayCap = (s.settings.dayCapH || 6) * 60;
  const gap = 10;
  const now = new Date();
  const todayStr = ymd(now);
  const nowM = nowMins();

  const days = [];
  for (let i = 0; i < 7; i++) {
    const date = addDays(weekStart, i);
    if (date < todayStr) continue;
    const lo = date === todayStr ? Math.max(w.wake + 30, Math.ceil((nowM + 20) / 15) * 15) : w.wake + 30;
    const hi = w.sleep - 60;
    if (hi - lo < 30) continue;
    const occupied = blocksFor(s, date).map((b) => [b.start - gap, b.start + b.dur + gap]);
    const load = sum(blocksFor(s, date).filter((b) => b.kind === 'work' && b.goalId), (b) => b.dur);
    days.push({ date, lo, hi, occupied, load, byGoal: {}, index: i });
  }

  const weekPlanned = plannedByGoal(s, weekStart, addDays(weekStart, 6));
  const queues = goals.map((g) => {
    let left = Math.max(0, g.hours * 60 - (weekPlanned[g.id] || 0));
    const chunk = TIERS[g.tier].chunk;
    const list = [];
    while (left >= 30) {
      let len = Math.min(chunk, left);
      if (left - len < 30) len = left;
      len = Math.min(Math.round(len / 15) * 15, chunk + 30);
      list.push(len);
      left -= len;
    }
    return { goal: g, list, rest: left };
  });

  const proposals = [];
  const unplaced = {};
  const passes = Math.max(0, ...queues.map((q) => q.list.length));
  for (let pass = 0; pass < passes; pass++) {
    for (const q of queues) {
      const len = q.list[pass];
      if (!len) continue;
      const wantPeak = q.goal.tier === 'core';
      let best = null;
      for (const day of days) {
        if (day.load + len > dayCap) continue;
        for (let st = Math.ceil(day.lo / 15) * 15; st + len <= day.hi; st += 15) {
          if (day.occupied.some(([a, b]) => st < b && st + len > a)) continue;
          const mid = st + len / 2;
          const inPeak = mid >= peak[0] && mid <= peak[1];
          let score = 100 - (day.load / dayCap) * 40 - (day.byGoal[q.goal.id] || 0) * 28 - day.index * 0.8;
          score += wantPeak ? (inPeak ? 22 : 0) : inPeak ? 0 : 10;
          score -= Math.abs(st - (peak[0] + 30)) / 60;
          if (!best || score > best.score) best = { score, day, st, inPeak };
        }
      }
      if (!best) {
        unplaced[q.goal.id] = (unplaced[q.goal.id] || 0) + len;
        continue;
      }
      best.day.occupied.push([best.st - gap, best.st + len + gap]);
      best.day.load += len;
      best.day.byGoal[q.goal.id] = (best.day.byGoal[q.goal.id] || 0) + 1;
      proposals.push({
        id: uid(),
        date: best.day.date,
        start: best.st,
        dur: len,
        goalId: q.goal.id,
        title: q.goal.title,
        reason: wantPeak && best.inPeak ? `${TIERS[q.goal.tier].short} goal in your ${s.settings.peak} peak` : `${TIERS[q.goal.tier].short} goal, kept clear of your other blocks`,
      });
    }
  }
  for (const q of queues) if (q.rest > 0) unplaced[q.goal.id] = (unplaced[q.goal.id] || 0) + q.rest;

  // Link the most urgent open task of each goal to its blocks, in time order.
  const taken = new Set(s.blocks.filter((b) => b.taskId && !b.done).map((b) => b.taskId));
  for (const g of goals) {
    const tasks = s.tasks
      .filter((t) => !t.done && t.goalId === g.id && !taken.has(t.id))
      .sort((a, b) => (a.due || '9999').localeCompare(b.due || '9999') || (b.priority || 0) - (a.priority || 0));
    const mine = proposals.filter((p) => p.goalId === g.id).sort((a, b) => a.date.localeCompare(b.date) || a.start - b.start);
    mine.forEach((p, i) => {
      if (tasks[i]) {
        p.taskId = tasks[i].id;
        p.title = tasks[i].title;
      }
    });
  }
  return { proposals, unplaced: Object.entries(unplaced).map(([goalId, minutes]) => ({ goalId, minutes })) };
}

// Quick add parser: "Draft report tomorrow 14:00 45m #work !high"

const WEEKDAYS = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];
const MONTH_KEYS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];

export function parseQuick(text, s) {
  let t = ` ${text} `;
  const out = { title: '', goalId: null, due: null, time: null, est: null, priority: 0, chips: [] };
  const take = (re, fn) => {
    const m = t.match(re);
    if (!m) return false;
    t = t.replace(re, ' ');
    fn(m);
    return true;
  };
  const now = today();

  take(/\s#([\w-]+)/, (m) => {
    const key = slug(m[1]);
    const goals = seasonGoals(s);
    const g = goals.find((x) => slug(x.title) === key) || goals.find((x) => slug(x.title).startsWith(key)) || goals.find((x) => slug(x.title).includes(key));
    if (g) {
      out.goalId = g.id;
      out.chips.push({ kind: 'goal', label: g.title, goalId: g.id });
    } else out.chips.push({ kind: 'warn', label: `No goal "${m[1]}"` });
  });
  take(/\s!(high|h|1|!|med|m|2|low|l|3)\b/i, (m) => {
    const k = m[1].toLowerCase();
    out.priority = k === 'high' || k === 'h' || k === '1' || k === '!' ? 2 : k === 'med' || k === 'm' || k === '2' ? 1 : 0;
    if (out.priority) out.chips.push({ kind: 'prio', label: out.priority === 2 ? 'High priority' : 'Medium priority' });
  });
  take(/\s(\d+(?:\.\d+)?)\s?(hours?|hrs?|h|minutes?|mins?|m)\b/i, (m) => {
    const n = parseFloat(m[1]);
    out.est = Math.round(/^h/i.test(m[2]) ? n * 60 : n);
    out.chips.push({ kind: 'est', label: out.est >= 60 ? `${(out.est / 60).toFixed(1).replace('.0', '')} h` : `${out.est} min` });
  });
  take(/\s(?:at\s)?(\d{1,2}):(\d{2})\s?(am|pm)?\b/i, (m) => {
    let hh = +m[1];
    if (m[3]) hh = (hh % 12) + (/pm/i.test(m[3]) ? 12 : 0);
    out.time = hh * 60 + +m[2];
  }) ||
    take(/\s(?:at\s)?(\d{1,2})\s?(am|pm)\b/i, (m) => {
      out.time = ((+m[1] % 12) + (/pm/i.test(m[2]) ? 12 : 0)) * 60;
    }) ||
    take(/\sat\s(\d{1,2})\b/i, (m) => {
      out.time = +m[1] * 60;
    });

  const setDue = (d) => {
    out.due = d;
  };
  take(/\s(\d{4}-\d{2}-\d{2})\b/, (m) => setDue(m[1])) ||
    take(/\s(today|tonight)\b/i, () => setDue(now)) ||
    take(/\s(tomorrow|tmrw|tmr)\b/i, () => setDue(addDays(now, 1))) ||
    take(/\snext week\b/i, () => setDue(addDays(weekStartOf(now, 1), 7))) ||
    take(/\sin (\d+) days?\b/i, (m) => setDue(addDays(now, +m[1]))) ||
    take(/\s(?:on\s)?(sun|mon|tue|tues|wed|thu|thur|thurs|fri|sat)[a-z]*\b/i, (m) => {
      const target = WEEKDAYS.indexOf(m[1].slice(0, 3).toLowerCase());
      let diff = (target - dow(now) + 7) % 7;
      if (diff === 0) diff = 7;
      setDue(addDays(now, diff));
    }) ||
    take(/\s(\d{1,2})\s(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\b/i, (m) => {
      const y = parseYmd(now).getFullYear();
      let d = `${y}-${String(MONTH_KEYS.indexOf(m[2].toLowerCase()) + 1).padStart(2, '0')}-${String(+m[1]).padStart(2, '0')}`;
      if (d < now) d = `${y + 1}${d.slice(4)}`;
      setDue(d);
    }) ||
    take(/\s(\d{1,2})\/(\d{1,2})\b/, (m) => {
      const y = parseYmd(now).getFullYear();
      let d = `${y}-${String(+m[2]).padStart(2, '0')}-${String(+m[1]).padStart(2, '0')}`;
      if (d < now) d = `${y + 1}${d.slice(4)}`;
      setDue(d);
    });
  if (out.time !== null && !out.due) out.due = now;
  if (out.due) out.chips.unshift({ kind: 'due', label: out.due === now ? 'Today' : out.due === addDays(now, 1) ? 'Tomorrow' : `${DAYS[dow(out.due)]} ${parseYmd(out.due).getDate()}/${parseYmd(out.due).getMonth() + 1}` });
  if (out.time !== null) out.chips.splice(out.due ? 1 : 0, 0, { kind: 'time', label: `At ${String(Math.floor(out.time / 60)).padStart(2, '0')}:${String(out.time % 60).padStart(2, '0')}, will be scheduled` });
  out.title = t.replace(/\s+/g, ' ').trim();
  return out;
}

// Focus analytics

export function focusMatrix(s, days = 60) {
  const from = addDays(today(), -days);
  const m = Array.from({ length: 7 }, () => Array(24).fill(0));
  for (const x of s.sessions) {
    if (tsToYmd(x.start) < from) continue;
    const d = dow(tsToYmd(x.start));
    const hh = Math.floor(tsToMins(x.start) / 60);
    m[d][hh] += x.actualMin;
  }
  return m;
}

export function hourStats(s, days = 60) {
  const from = addDays(today(), -days);
  const rows = Array.from({ length: 24 }, (_, hh) => ({ hour: hh, n: 0, minutes: 0, q: 0, energy: 0, en: 0 }));
  for (const x of s.sessions) {
    if (tsToYmd(x.start) < from) continue;
    const r = rows[Math.floor(tsToMins(x.start) / 60)];
    r.n++;
    r.minutes += x.actualMin;
    r.q += x.quality || 0;
    if (x.energy) {
      r.energy += x.energy;
      r.en++;
    }
  }
  return rows.map((r) => ({ ...r, avgQ: r.n ? r.q / r.n : 0, avgEnergy: r.en ? r.energy / r.en : 0 }));
}

export function energyByGoal(s, days = 60) {
  const from = addDays(today(), -days);
  const all = s.sessions.filter((x) => x.energy && tsToYmd(x.start) >= from);
  if (all.length < 3) return { rows: [], base: null };
  const base = sum(all, (x) => x.energy) / all.length;
  const rows = seasonGoals(s)
    .map((g) => {
      const mine = all.filter((x) => x.goalId === g.id);
      return { goal: g, n: mine.length, avg: mine.length ? sum(mine, (x) => x.energy) / mine.length : null };
    })
    .filter((r) => r.n >= 2);
  return { rows, base };
}

export function focusQuality({ plannedMin, actualMin, distractions = 0, tabAways = 0, awayMs = 0, pauses = 0, finished }) {
  let q = 100;
  q -= distractions * 7;
  q -= tabAways * 4;
  q -= Math.min(25, ((awayMs / 60000) / Math.max(actualMin, 1)) * 60);
  q -= pauses * 3;
  if (!finished) q -= (1 - clamp(actualMin / Math.max(plannedMin, 1), 0, 1)) * 35;
  return clamp(Math.round(q), 5, 100);
}
export const qualityLabel = (q) => (q >= 85 ? 'Deep' : q >= 65 ? 'Steady' : q >= 40 ? 'Choppy' : 'Scattered');

// Signals: plain rule based suggestions. An AI coach can replace or extend this later.

export function signals(s) {
  const out = [];
  const goals = seasonGoals(s);
  if (!goals.length) return out;
  const ws = weekStartOf(today());
  const planned = plannedByGoal(s, ws, addDays(ws, 6));
  const prog = seasonProgress(activeSeason(s));

  for (const g of goals) {
    const tr = goalTrajectory(s, g);
    if (tr.status === 'risk') out.push({ id: `risk-${g.id}`, tone: 'bad', goalId: g.id, title: `${g.title} is at risk`, body: tr.reasons.join(' '), action: { label: 'Plan this week', run: 'autoplan' } });
    else if (tr.status === 'adjust') out.push({ id: `adj-${g.id}`, tone: 'warn', goalId: g.id, title: `${g.title} needs a nudge`, body: tr.reasons.join(' '), action: { label: 'Review goal', run: 'goals' } });
    if (g.tier === 'core' && !(planned[g.id] > 0)) out.push({ id: `empty-${g.id}`, tone: 'warn', goalId: g.id, title: `Nothing scheduled for ${g.title}`, body: 'It is a core goal and this week has no time set aside for it.', action: { label: 'Auto-plan the week', run: 'autoplan' } });
  }

  const cap = weeklyCapacityHours(s, ws);
  const targets = sum(goals, (g) => g.hours);
  if (targets > cap * 1.05) out.push({ id: 'overcommit', tone: 'warn', title: 'Targets are bigger than your week', body: `You aim for ${targets}h a week, and about ${cap.toFixed(0)}h is realistic once routines and rest are removed.`, action: { label: 'Adjust goals', run: 'goals' } });

  const hs = hourStats(s).filter((r) => r.n >= 3).sort((a, b) => b.avgQ - a.avgQ)[0];
  if (hs) out.push({ id: 'besthour', tone: 'win', title: `You focus best around ${String(hs.hour).padStart(2, '0')}:00`, body: `Sessions starting in that hour average ${Math.round(hs.avgQ)} out of 100 for focus quality. Protect it for your core goal.` });

  const overdue = s.tasks.filter((t) => !t.done && t.due && t.due < today()).length;
  if (overdue >= 3) out.push({ id: 'overdue', tone: 'warn', title: `${overdue} tasks are overdue`, body: 'Reschedule or drop them so the list reflects what is real.', action: { label: 'Open tasks', run: 'tasks' } });

  const st = streak(s);
  if (st >= 3) out.push({ id: 'streak', tone: 'win', title: `${st} day focus streak`, body: 'At least 25 minutes of focused work each day. Keep the chain going.' });

  const lastRitual = Object.keys(s.ritual).filter((d) => s.ritual[d].evening).sort().at(-1);
  if (prog && prog.elapsed > 4 && (!lastRitual || diffDays(lastRitual, today()) >= 3)) out.push({ id: 'ritual', tone: 'info', title: 'Close the day tonight', body: 'You have not reflected for a few days. Two minutes keeps the plan honest.', action: { label: 'Reflect now', run: 'evening' } });

  const order = { bad: 0, warn: 1, info: 2, win: 3 };
  return out.sort((a, b) => order[a.tone] - order[b.tone]);
}
