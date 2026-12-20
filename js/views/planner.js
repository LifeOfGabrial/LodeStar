// Planner: time blocking for day, three day, week and month, with drag, resize and auto plan.

import { h, today, addDays, ymd, parseYmd, dow, weekStartOf, longDate, rangeLabel, fmtTime, fmtDur, fmtHours, nowMins, toInputTime, fromInputTime, DAYS, DAYS_FULL, MONTHS_FULL, clamp, sum, dayMonth, uid, plural } from '../util.js';
import { icon } from '../icons.js';
import { store } from '../store.js';
import { A } from '../actions.js';
import { nav } from '../nav.js';
import { focus } from '../focusctl.js';
import { blocksFor, dayWindow, goalById, goalColor, seasonGoals, plannedByGoal, investedByGoal, suggestWeek, TIERS, rangeDates } from '../engine.js';
import { modal, field, segmented, stepper, goalChips, confirmBox, toast, pill, emptyState } from '../ui.js';
import { parseICS } from '../ics.js';
import { openTaskModal } from './tasks.js';

const PX = 58;
let view = 'week';
let anchor = today();
let lastScroll = null;

if (typeof window !== 'undefined' && window.matchMedia && window.matchMedia('(max-width: 760px)').matches) view = 'day';

const snap = (m) => Math.round(m / 15) * 15;

export function gotoWeek(date) {
  anchor = date;
  view = 'week';
}

function visibleRange(s) {
  const w = dayWindow(s);
  return { a: Math.max(0, Math.floor(w.wake / 60) - 1), z: Math.min(24, Math.ceil(w.sleep / 60) + 1) };
}

function daysFor() {
  if (view === 'day') return [anchor];
  if (view === '3day') return [anchor, addDays(anchor, 1), addDays(anchor, 2)];
  const ws = weekStartOf(anchor);
  return rangeDates(ws, addDays(ws, 6));
}

// Side by side layout for overlapping blocks.
function lanes(list) {
  const items = list.map((b) => ({ b, start: b.start, end: b.start + Math.max(b.dur, 20) })).sort((x, y) => x.start - y.start || y.end - x.end);
  const out = [];
  let cluster = [];
  let clusterEnd = -1;
  const flush = () => {
    const ends = [];
    for (const it of cluster) {
      let l = ends.findIndex((e) => e <= it.start);
      if (l < 0) { l = ends.length; ends.push(it.end); } else ends[l] = it.end;
      it.lane = l;
    }
    cluster.forEach((it) => { it.lanes = ends.length; out.push(it); });
    cluster = [];
  };
  for (const it of items) {
    if (cluster.length && it.start >= clusterEnd) { flush(); clusterEnd = -1; }
    cluster.push(it);
    clusterEnd = Math.max(clusterEnd, it.end);
  }
  flush();
  return out;
}

/* Modals */

export function openBlockModal(init) {
  const s = store.state;
  const editing = init.block && init.block.kind === 'work' ? init.block : null;
  const editingBusy = init.block && init.block.kind === 'event' ? init.block : null;
  const t = {
    mode: editingBusy ? 'busy' : 'work',
    title: (editing || editingBusy)?.title || '',
    goalId: editing ? editing.goalId : init.goalId || null,
    taskId: editing ? editing.taskId : init.taskId || null,
    date: init.date,
    start: init.start,
    dur: init.dur || 60,
    done: !!editing?.done,
  };
  const title = h('input', { type: 'text', value: t.title, placeholder: 'What are you doing?', 'aria-label': 'Title' });
  const date = h('input', { type: 'date', value: t.date });
  const time = h('input', { type: 'time', step: 300, value: toInputTime(t.start) });
  const taskSel = h('select');
  const fillTasks = () => {
    const tasks = s.tasks.filter((x) => (!x.done && (!t.goalId || x.goalId === t.goalId)) || x.id === t.taskId);
    taskSel.replaceChildren(h('option', { value: '' }, 'No task'), ...tasks.map((x) => h('option', { value: x.id, selected: x.id === t.taskId }, x.title)));
  };
  fillTasks();
  taskSel.addEventListener('change', () => {
    t.taskId = taskSel.value || null;
    const task = s.tasks.find((x) => x.id === t.taskId);
    if (task) { if (!title.value.trim()) title.value = task.title; if (!t.goalId && task.goalId) { t.goalId = task.goalId; drawGoals(); } if (task.est && !editing) { t.dur = task.est; durBox.replaceChildren(makeDur()); } }
  });
  const goalBox = h('div');
  const drawGoals = () => goalBox.replaceChildren(goalChips(t.goalId, (id) => { t.goalId = id; fillTasks(); }));
  drawGoals();
  const durBox = h('div');
  const makeDur = () => stepper(t.dur, { min: 15, max: 600, step: 15, unit: 'm', onChange: (v) => { t.dur = v; } });
  durBox.append(makeDur());
  const workOnly = h('div.stack', field('Goal', goalBox), field('Task', taskSel));
  const modeSeg = editing || editingBusy ? null : segmented([{ label: 'Work block', value: 'work', icon: 'target' }, { label: 'Busy time', value: 'busy', icon: 'clock' }], t.mode, (v) => { t.mode = v; workOnly.style.display = v === 'busy' ? 'none' : ''; });
  if (t.mode === 'busy') workOnly.style.display = 'none';
  const done = editing ? h('label.row', { style: 'gap:10px' }, h('input', { type: 'checkbox', checked: t.done, onchange: (e) => { t.done = e.target.checked; } }), 'Mark as done') : null;

  modal({
    title: editing || editingBusy ? 'Edit block' : 'New block',
    body: h('div.stack', modeSeg, field('Title', title), workOnly, h('div.grid3', field('Day', date), field('Start', time), field('Length', durBox)), done, editingBusy && editingBusy.src === 'ics' && h('p.faint', 'This came from an imported calendar. Re-importing will refresh it.')),
    actions: [
      (editing || editingBusy) && { label: 'Delete', kind: 'danger', icon: 'trash', onClick: () => { if (editing) A.deleteBlock(editing.id); else store.update((st) => { st.external = st.external.filter((e) => e.id !== editingBusy.id); }); toast('Block deleted'); } },
      editing && { label: 'Make routine', icon: 'repeat', onClick: () => { setTimeout(() => openRoutineModal({ title: title.value, goalId: t.goalId, days: [dow(date.value)], start: fromInputTime(time.value), dur: t.dur }), 140); } },
      editing && !editing.done && { label: 'Focus', icon: 'play', onClick: () => { if (!focus.active) focus.start({ plannedMin: Math.min(t.dur, 120), goalId: t.goalId, taskId: t.taskId, blockId: editing.id, sound: s.settings.sound, volume: s.settings.volume }); nav.go('focus'); } },
      { label: 'Cancel' },
      { label: editing || editingBusy ? 'Save' : 'Add block', kind: 'primary', onClick: () => {
        const g = goalById(s, t.goalId);
        const name = title.value.trim() || (t.mode === 'busy' ? 'Busy' : g ? g.title : 'Focus block');
        const base = { date: date.value, start: fromInputTime(time.value), dur: t.dur, title: name };
        if (t.mode === 'busy') {
          if (editingBusy) store.update((st) => { Object.assign(st.external.find((e) => e.id === editingBusy.id) || {}, base); });
          else store.update((st) => { st.external.push({ id: uid(), src: 'manual', ...base }); });
        } else if (editing) A.updateBlock(editing.id, { ...base, goalId: t.goalId, taskId: t.taskId, done: t.done });
        else A.addBlock({ ...base, goalId: t.goalId, taskId: t.taskId });
      } },
    ].filter(Boolean),
  });
}

function openRoutineBlockModal(b) {
  const r = store.state.routines.find((x) => x.id === b.routineId);
  modal({
    title: b.title,
    size: 'sm',
    body: h('div.stack.sm', h('p.muted', `${fmtTime(b.start)} to ${fmtTime(b.start + b.dur)}, repeats ${r ? r.days.map((d) => DAYS[d]).join(', ') : ''}`)),
    actions: [
      { label: b.done ? 'Mark not done' : 'Mark done', icon: 'check', kind: 'primary', onClick: () => { A.toggleBlock(b); } },
      { label: 'Skip this day', onClick: () => { A.skipRoutine(b.routineId, b.date); toast('Skipped for this day'); } },
      { label: 'Edit routine', icon: 'edit', onClick: () => { setTimeout(() => r && openRoutineModal(r), 140); } },
    ],
  });
}

export function openRoutineModal(init = {}) {
  const r = { id: init.id, title: init.title || '', goalId: init.goalId || null, days: [...(init.days || [1, 2, 3, 4, 5])], start: init.start ?? 420, dur: init.dur || 60 };
  const title = h('input', { type: 'text', value: r.title, placeholder: 'Gym, study hour, reading', 'aria-label': 'Routine name' });
  const time = h('input', { type: 'time', value: toInputTime(r.start) });
  const dayBox = h('div.chip-row');
  const drawDays = () => dayBox.replaceChildren(...[1, 2, 3, 4, 5, 6, 0].map((d) => h(`button.chip${r.days.includes(d) ? '.on' : ''}`, { type: 'button', onclick: () => { r.days = r.days.includes(d) ? r.days.filter((x) => x !== d) : [...r.days, d]; drawDays(); } }, DAYS[d])));
  drawDays();
  modal({
    title: init.id ? 'Edit routine' : 'New routine',
    body: h('div.stack', field('Name', title), field('Goal it serves', goalChips(r.goalId, (id) => { r.goalId = id; }), 'Linked routines count toward the goal’s weekly hours.'), field('Repeats on', dayBox), h('div.grid2', field('Start', time), field('Length', stepper(r.dur, { min: 15, max: 480, step: 15, unit: 'm', onChange: (v) => { r.dur = v; } })))),
    actions: [
      init.id && { label: 'Delete', kind: 'danger', icon: 'trash', onClick: async () => { if (await confirmBox('Delete this routine and all its future blocks?')) A.deleteRoutine(init.id); else return false; } },
      { label: 'Cancel' },
      { label: 'Save routine', kind: 'primary', onClick: () => {
        if (!title.value.trim() || !r.days.length) { title.focus(); return false; }
        A.saveRoutine({ id: init.id || uid(), title: title.value.trim(), goalId: r.goalId, days: r.days, start: fromInputTime(time.value), dur: r.dur, from: init.id ? undefined : today() });
        toast('Routine saved');
      } },
    ].filter(Boolean),
  });
}

function openRoutinesList() {
  const body = h('div.stack.sm');
  const draw = () => {
    const s = store.state;
    body.replaceChildren(s.routines.length ? s.routines.map((r) => {
      const g = goalById(s, r.goalId);
      return h('div.task', h('i.dot', { style: { '--c': g ? goalColor(g) : 'var(--text-3)' } }), h('span.title', r.title), h('span.meta', `${r.days.map((d) => DAYS[d]).join(' ')} · ${fmtTime(r.start)} · ${fmtDur(r.dur)}`), h('button.icon-btn', { type: 'button', 'aria-label': 'Edit', onclick: () => { api.close(); setTimeout(() => openRoutineModal(r), 140); } }, icon('edit', 16)));
    }) : h('p.muted', 'Routines are blocks that repeat every week, like the gym or a study hour. They appear on the planner automatically.'));
  };
  draw();
  const api = modal({ title: 'Routines', body, actions: [{ label: 'Add routine', icon: 'plus', kind: 'primary', onClick: () => { setTimeout(() => openRoutineModal(), 140); } }, { label: 'Close' }] });
}

function importCalendar() {
  const input = h('input', { type: 'file', accept: '.ics,text/calendar', style: 'display:none' });
  input.addEventListener('change', async () => {
    const file = input.files[0];
    if (!file) return;
    try {
      const { events, skippedAllDay } = parseICS(await file.text());
      store.update((st) => {
        st.external = st.external.filter((e) => e.src !== 'ics');
        st.external.push(...events);
      });
      toast(`Imported ${plural(events.length, 'event')}${skippedAllDay ? `, skipped ${plural(skippedAllDay, 'all day event')}` : ''}`);
    } catch (e) {
      toast('That file could not be read as a calendar');
    }
  });
  document.body.append(input);
  input.click();
  setTimeout(() => input.remove(), 60000);
}

function autoPlan(weekStartDate) {
  const s = store.state;
  if (!seasonGoals(s).length) return toast('Add goals first so there is something to plan');
  const { proposals, unplaced } = suggestWeek(s, weekStartDate);
  if (!proposals.length) {
    return modal({ title: 'Nothing to add', size: 'sm', body: h('p.muted', unplaced.length ? 'There is no free room left this week for your remaining hours. Trim a goal, or look at next week.' : 'Every goal already has its weekly hours on the calendar.'), actions: [{ label: 'Next week', onClick: () => { anchor = addDays(weekStartDate, 7); nav.go('planner'); } }, { label: 'OK', kind: 'primary' }] });
  }
  const chosen = new Set(proposals.map((p) => p.id));
  const body = h('div.stack');
  const foot = h('span');
  const drawFoot = () => { foot.textContent = `Add ${plural(chosen.size, 'block')}`; };
  const byDay = new Map();
  proposals.sort((a, b) => a.date.localeCompare(b.date) || a.start - b.start).forEach((p) => (byDay.has(p.date) ? byDay.get(p.date) : byDay.set(p.date, []).get(p.date)).push(p));
  body.append(h('p.muted', 'Core goals go into your best hours, and nothing lands on top of what you already have. Untick anything you do not want.'));
  for (const [d, list] of byDay) {
    body.append(h('div', h('b', { style: 'display:block;margin-bottom:6px' }, longDate(d)), ...list.map((p) => {
      const g = goalById(s, p.goalId);
      return h('label.task', { style: 'cursor:pointer' }, h('input', { type: 'checkbox', checked: true, onchange: (e) => { e.target.checked ? chosen.add(p.id) : chosen.delete(p.id); drawFoot(); } }), h('i.dot', { style: { '--c': goalColor(g) } }), h('span.title', { style: 'white-space:normal' }, h('b', `${fmtTime(p.start)} to ${fmtTime(p.start + p.dur)}`), ' ', p.title, h('div.faint', { style: 'font-size:12.5px' }, p.reason)), h('span.meta', fmtDur(p.dur)));
    })));
  }
  if (unplaced.length) body.append(h('div.signal.warn', h('div.sig-ico', icon('flag', 17)), h('div', h('h4', 'Not everything fit'), h('p', unplaced.map((u) => `${goalById(s, u.goalId)?.title}: ${fmtHours(u.minutes)} left over`).join('. ') + '. Free some time or lower the weekly hours.'))));
  drawFoot();
  modal({
    title: 'Your suggested week', size: 'lg', body,
    actions: [{ label: 'Cancel' }, { label: 'Add blocks', kind: 'primary', icon: 'wand', onClick: () => {
      if (!chosen.size) return false;
      A.addBlocks(proposals.filter((p) => chosen.has(p.id)).map(({ id, reason, ...rest }) => rest));
      toast(`Added ${plural(chosen.size, 'block')} to your week`);
    } }],
  });
  // Show the live count on the primary button.
  setTimeout(() => { const btn = document.querySelector('.modal-foot .btn.primary'); if (btn) { btn.lastChild.replaceWith(foot); } }, 0);
}

/* Calendar grid */

function buildGrid(page, s, days, range, cleanups) {
  const w = dayWindow(s);
  const totalH = (range.z - range.a) * PX;
  const cols = days.length;
  const gridCols = `56px repeat(${cols}, minmax(${cols > 3 ? 120 : 160}px, 1fr))`;
  const todayStr = today();
  const cap = (s.settings.dayCapH || 6) * 60;

  const head = h('div.cal-head', { style: { gridTemplateColumns: gridCols } }, h('div', { style: 'border:0' }),
    ...days.map((d) => {
      const work = sum(blocksFor(s, d).filter((b) => b.kind !== 'event' && b.goalId), (b) => b.dur);
      return h(`div${d === todayStr ? '.today' : ''}`, { onclick: () => { if (view !== 'day') { view = 'day'; anchor = d; nav.go('planner'); } }, style: view !== 'day' ? 'cursor:pointer' : '' },
        h('div.dn', DAYS[dow(d)]), h('div.dd', parseYmd(d).getDate()), h('div.load', h('i', { style: { width: `${clamp((work / cap) * 100, 0, 100)}%`, background: work > cap ? 'var(--bad)' : 'var(--accent)' } })));
    }));

  const times = h('div.cal-times', { style: { height: `${totalH}px` } });
  for (let hr = range.a; hr < range.z; hr++) if (hr > range.a) times.append(h('span', { style: { top: `${(hr - range.a) * PX}px` } }, fmtTime(hr * 60)));
  const grid = h('div.cal-grid', { style: { gridTemplateColumns: gridCols } }, times);

  const y2min = (col, clientY) => range.a * 60 + ((clientY - col.getBoundingClientRect().top) / PX) * 60;

  days.forEach((d) => {
    const col = h(`div.cal-col${d === todayStr ? '.today' : ''}`, { style: { height: `${totalH}px` }, dataset: { date: d } });
    for (let hr = range.a; hr < range.z; hr++) {
      col.append(h('div.hr', { style: { top: `${(hr - range.a) * PX}px` } }), h('div.hr.half', { style: { top: `${(hr - range.a) * PX + PX / 2}px` } }));
    }
    const sleepTop = (w.sleep - range.a * 60) / 60 * PX;
    if (w.wake > range.a * 60) col.append(h('div.asleep', { style: { top: '0', height: `${((w.wake - range.a * 60) / 60) * PX}px` } }));
    if (w.sleep < range.z * 60) col.append(h('div.asleep', { style: { top: `${sleepTop}px`, bottom: '0' } }));

    lanes(blocksFor(s, d)).forEach(({ b, lane, lanes: n }) => col.append(blockEl(b, lane, n, range, col)));

    if (d === todayStr) {
      const line = h('div.now-line');
      const place = () => { const m = nowMins(); line.style.display = m >= range.a * 60 && m <= range.z * 60 ? '' : 'none'; line.style.top = `${((m - range.a * 60) / 60) * PX}px`; };
      place();
      col.append(line);
      const iv = setInterval(place, 30000);
      cleanups.push(() => clearInterval(iv));
    }

    // Drag to create a block.
    col.addEventListener('pointerdown', (e) => {
      if (e.button !== 0 || e.target.closest('.blk')) return;
      const startMin = clamp(snap(y2min(col, e.clientY) - 7), range.a * 60, range.z * 60 - 15);
      const ghost = h('div.blk.ghost', { style: { '--c': 'var(--accent)', top: `${((startMin - range.a * 60) / 60) * PX}px`, height: '10px', pointerEvents: 'none' } }, h('b', 'New block'));
      col.append(ghost);
      let moved = false;
      let dur = 60;
      col.setPointerCapture(e.pointerId);
      const move = (ev) => {
        const end = snap(y2min(col, ev.clientY));
        if (Math.abs(end - startMin) >= 15) moved = true;
        if (moved) { dur = Math.max(15, end - startMin); ghost.style.height = `${(dur / 60) * PX - 2}px`; ghost.lastChild.textContent = `${fmtTime(startMin)} · ${fmtDur(dur)}`; }
      };
      const up = () => {
        col.removeEventListener('pointermove', move);
        col.removeEventListener('pointerup', up);
        col.removeEventListener('pointercancel', up);
        ghost.remove();
        openBlockModal({ date: d, start: startMin, dur: moved ? dur : 60 });
      };
      col.addEventListener('pointermove', move);
      col.addEventListener('pointerup', up);
      col.addEventListener('pointercancel', () => { ghost.remove(); col.removeEventListener('pointermove', move); col.removeEventListener('pointerup', up); });
    });

    // Drop a task from the tray.
    col.addEventListener('dragover', (e) => { e.preventDefault(); });
    col.addEventListener('drop', (e) => {
      e.preventDefault();
      const id = (e.dataTransfer.getData('text/plain') || '').replace('task:', '');
      const task = s.tasks.find((x) => x.id === id);
      if (!task) return;
      const start = clamp(snap(y2min(col, e.clientY) - 10), range.a * 60, range.z * 60 - 15);
      A.addBlock({ date: d, start, dur: task.est || 45, goalId: task.goalId, taskId: task.id, title: task.title });
      toast(`Scheduled for ${fmtTime(start)}`);
    });
    grid.append(col);
  });
  return { head, grid };
}

function blockEl(b, lane, n, range, col) {
  const s = store.state;
  const g = goalById(s, b.goalId);
  const top = ((b.start - range.a * 60) / 60) * PX;
  const height = Math.max((b.dur / 60) * PX - 2, 22);
  const width = 100 / n;
  const el = h(`div.blk${b.kind === 'routine' ? '.routine' : ''}${b.kind === 'event' ? '.event' : ''}${b.done ? '.done' : ''}`, {
    style: { top: `${top}px`, height: `${height}px`, left: `calc(${lane * width}% + 3px)`, right: 'auto', width: `calc(${width}% - 6px)`, '--c': g ? goalColor(g) : 'var(--text-3)' },
    title: `${b.title || ''}\n${fmtTime(b.start)} to ${fmtTime(b.start + b.dur)}`,
    tabindex: 0,
    role: 'button',
  }, h('b', b.title || (g && g.title) || 'Block'), height > 34 && h('small', `${fmtTime(b.start)} · ${fmtDur(b.dur)}${g ? ' · ' + g.title : ''}`), b.kind === 'work' && h('div.resize'));

  const open = () => (b.kind === 'routine' ? openRoutineBlockModal(b) : openBlockModal({ block: b, date: b.date, start: b.start, dur: b.dur }));
  el.addEventListener('keydown', (e) => { if (e.key === 'Enter') open(); });
  if (b.kind !== 'work') {
    el.addEventListener('click', open);
    el.addEventListener('pointerdown', (e) => e.stopPropagation());
    return el;
  }

  el.addEventListener('pointerdown', (e) => {
    if (e.button !== 0) return;
    e.stopPropagation();
    const resizing = !!e.target.closest('.resize');
    const y0 = e.clientY;
    const x0 = e.clientX;
    let moved = false;
    let curCol = col;
    let start = b.start;
    let dur = b.dur;
    el.setPointerCapture(e.pointerId);
    const move = (ev) => {
      const dy = ev.clientY - y0;
      if (!moved && Math.abs(dy) + Math.abs(ev.clientX - x0) < 5) return;
      if (!moved) { moved = true; el.classList.add('dragging'); }
      if (resizing) {
        dur = Math.max(15, snap(b.dur + (dy / PX) * 60));
        el.style.height = `${Math.max((dur / 60) * PX - 2, 22)}px`;
        return;
      }
      start = clamp(snap(b.start + (dy / PX) * 60), range.a * 60, range.z * 60 - 15);
      el.style.top = `${((start - range.a * 60) / 60) * PX}px`;
      el.style.left = '3px';
      el.style.width = 'calc(100% - 6px)';
      const under = document.elementsFromPoint(ev.clientX, ev.clientY).find((x) => x.classList && x.classList.contains('cal-col'));
      if (under && under !== curCol) { curCol = under; under.append(el); }
      el.lastChild && el.querySelector('small') && (el.querySelector('small').textContent = `${fmtTime(start)} · ${fmtDur(dur)}`);
    };
    const up = () => {
      el.removeEventListener('pointermove', move);
      el.removeEventListener('pointerup', up);
      el.removeEventListener('pointercancel', up);
      el.classList.remove('dragging');
      if (!moved) return open();
      A.updateBlock(b.id, resizing ? { dur } : { start, dur, date: curCol.dataset.date });
    };
    el.addEventListener('pointermove', move);
    el.addEventListener('pointerup', up);
    el.addEventListener('pointercancel', up);
  });
  return el;
}

function buildMonth(page, s) {
  const first = parseYmd(anchor);
  first.setDate(1);
  const gridStart = weekStartOf(ymd(first));
  const cells = [];
  const wrap = h('div.month');
  const order = Array.from({ length: 7 }, (_, i) => (i + s.settings.weekStart) % 7);
  order.forEach((d) => wrap.append(h('div.mh', DAYS[d])));
  for (let i = 0; i < 42; i++) {
    const d = addDays(gridStart, i);
    if (i >= 35 && parseYmd(d).getMonth() !== first.getMonth()) break;
    const list = blocksFor(s, d).filter((b) => b.kind !== 'routine' || true);
    const cell = h(`div.mc${d === today() ? '.today' : ''}${parseYmd(d).getMonth() !== first.getMonth() ? '.out' : ''}`, { onclick: () => { view = 'day'; anchor = d; nav.go('planner'); } },
      h('span.n', parseYmd(d).getDate()),
      ...list.slice(0, 3).map((b) => { const g = goalById(s, b.goalId); return h('div.tag', { style: { '--c': g ? goalColor(g) : 'var(--text-3)' } }, `${fmtTime(b.start)} ${b.title || (g && g.title) || ''}`); }),
      list.length > 3 && h('div.more', `+${list.length - 3} more`));
    wrap.append(cell);
  }
  return wrap;
}

function tray(s) {
  const ws = weekStartOf(anchor);
  const goals = seasonGoals(s).slice().sort((a, b) => TIERS[a.tier].order - TIERS[b.tier].order);
  const planned = plannedByGoal(s, ws, addDays(ws, 6));
  const inv = investedByGoal(s, ws, addDays(ws, 6));
  const scheduled = new Set(s.blocks.filter((b) => b.taskId && !b.done).map((b) => b.taskId));
  const todo = s.tasks.filter((t) => !t.done && !scheduled.has(t.id)).sort((a, b) => (a.due || '9999').localeCompare(b.due || '9999')).slice(0, 14);
  return h('aside.tray',
    h('div', h('h4', 'This week', h('span.faint', { style: 'font-weight:500;font-size:12.5px' }, 'planned of target')), goals.length ? goals.map((g) => {
      const pl = (planned[g.id] || 0) / 60;
      return h('div.goal-meter', h('div.top', h('span.row', { style: 'gap:8px' }, h('i.dot', { style: { '--c': goalColor(g) } }), g.title), h('span', { style: pl < g.hours * 0.99 ? 'color:var(--text-3)' : 'color:var(--ok)' }, `${pl.toFixed(1)} / ${g.hours}h`)), h('div.bar', { style: { '--c': goalColor(g) } }, h('i', { style: { width: `${Math.min(100, (pl / Math.max(g.hours, 0.5)) * 100)}%` } })));
    }) : h('p.faint', 'Goals you add will appear here with their weekly hours.')),
    h('div', h('h4', 'To schedule', h('button.icon-btn', { type: 'button', 'aria-label': 'New task', onclick: () => openTaskModal() }, icon('plus', 16))),
      todo.length ? h('div', h('p.faint', { style: 'font-size:12.5px;margin-bottom:8px' }, 'Drag a task onto the calendar.'), todo.map((t) => {
        const g = goalById(s, t.goalId);
        return h('div.tray-task', { draggable: true, ondragstart: (e) => { e.dataTransfer.setData('text/plain', `task:${t.id}`); e.dataTransfer.effectAllowed = 'copy'; } }, h('i.dot', { style: { '--c': g ? goalColor(g) : 'var(--text-3)' } }), h('span', t.title), t.est && h('small', fmtDur(t.est)));
      })) : h('p.faint', 'Everything open already has a slot.')),
    h('div.stack.sm', h('button.btn.sm', { type: 'button', onclick: openRoutinesList }, icon('repeat', 15), 'Routines'), h('button.btn.sm', { type: 'button', onclick: importCalendar }, icon('upload', 15), 'Import calendar file')));
}

export function render(root) {
  const s = store.state;
  const cleanups = [];
  const range = visibleRange(s);
  const wrapper = h('div.page.fill');
  const planner = h('div.planner');
  const left = h('div.cal-wrap');
  wrapper.append(planner);
  root.append(wrapper);

  const step = (dir) => {
    if (view === 'month') { const d = parseYmd(anchor); d.setMonth(d.getMonth() + dir, 1); anchor = ymd(d); }
    else anchor = addDays(anchor, dir * (view === 'day' ? 1 : view === '3day' ? 3 : 7));
    nav.go('planner');
  };
  const days = view === 'month' ? [] : daysFor();
  const label = view === 'month' ? `${MONTHS_FULL[parseYmd(anchor).getMonth()]} ${parseYmd(anchor).getFullYear()}` : view === 'day' ? longDate(anchor) : rangeLabel(days[0], days.at(-1));
  const weekToPlan = weekStartOf(anchor) < weekStartOf(today()) ? weekStartOf(today()) : weekStartOf(anchor);

  left.append(h('div.cal-bar',
    h('h2', label),
    h('div.row', { style: 'gap:4px' }, h('button.icon-btn', { type: 'button', 'aria-label': 'Previous', onclick: () => step(-1) }, icon('left', 18)), h('button.btn.sm', { type: 'button', onclick: () => { anchor = today(); nav.go('planner'); } }, 'Today'), h('button.icon-btn', { type: 'button', 'aria-label': 'Next', onclick: () => step(1) }, icon('right', 18))),
    h('div.spacer'),
    segmented([{ label: 'Day', value: 'day' }, { label: '3 days', value: '3day' }, { label: 'Week', value: 'week' }, { label: 'Month', value: 'month' }], view, (v) => { view = v; nav.go('planner'); }),
    h('button.btn.sm', { type: 'button', onclick: () => autoPlan(weekToPlan) }, icon('wand', 15), 'Auto-plan week'),
    h('button.btn.sm.primary', { type: 'button', onclick: () => openBlockModal({ date: anchor < today() ? today() : anchor, start: Math.max(dayWindow(s).wake + 60, Math.ceil(nowMins() / 15) * 15 + 15) % 1440, dur: 60 }) }, icon('plus', 15), 'New block')));

  if (view === 'month') {
    const scroll = h('div.cal-scroll', { style: { borderTop: '0', paddingTop: '4px' } }, buildMonth(wrapper, s));
    left.append(scroll);
  } else {
    const { head, grid } = buildGrid(wrapper, s, days, range, cleanups);
    const scroll = h('div.cal-scroll', head, grid);
    left.append(scroll);
    const initial = () => {
      const target = days.includes(today()) ? Math.max(nowMins() - 100, dayWindow(s).wake - 30) : dayWindow(s).wake - 30;
      return Math.max(0, ((target - range.a * 60) / 60) * PX);
    };
    requestAnimationFrame(() => { scroll.scrollTop = lastScroll ?? initial(); });
    scroll.addEventListener('scroll', () => { lastScroll = scroll.scrollTop; });
  }
  planner.append(left, tray(s));

  if (nav.take() === 'autoplan') setTimeout(() => autoPlan(weekToPlan), 250);
  return () => cleanups.forEach((fn) => fn());
}
