// Focus: a calm place to do deep work, with a quality score for every session.

import { h, html, today, fmtClock, fmtDur, fmtHours, tsToYmd, tsToMins, fmtTime, dayLabel, sum } from '../util.js';
import { icon } from '../icons.js';
import { store } from '../store.js';
import { A } from '../actions.js';
import { nav } from '../nav.js';
import { focus } from '../focusctl.js';
import { ambient, SOUNDS } from '../sound.js';
import { goalById, goalColor, seasonGoals, qualityLabel, dayFocusMinutes, streak } from '../engine.js';
import { modal, field, stepper, toast, pill } from '../ui.js';

const sel = { mins: null, taskId: null, goalId: null, sound: null };

function dial(p, cls) {
  const r = 92;
  const c = 2 * Math.PI * r;
  const wrap = h(`div.dial${cls ? '.' + cls : ''}`);
  wrap.append(html(`<svg viewBox="0 0 200 200" aria-hidden="true">
    <circle class="halo" cx="100" cy="100" r="95" fill="none" stroke="rgba(var(--accent-rgb),.09)" stroke-width="9"/>
    <circle cx="100" cy="100" r="${r}" fill="none" style="stroke:var(--track)" stroke-width="4"/>
    <circle class="prog" cx="100" cy="100" r="${r}" fill="none" style="stroke:var(--accent);transition:stroke-dashoffset .3s linear" stroke-width="5" stroke-linecap="round" stroke-dasharray="${c}" stroke-dashoffset="${c * (1 - p)}" transform="rotate(-90 100 100)"/>
  </svg>`));
  wrap.setOffset = (pp) => wrap.querySelector('.prog').setAttribute('stroke-dashoffset', c * (1 - pp));
  return wrap;
}

function soundRow(current, onPick) {
  const row = h('div.sound-row');
  const draw = (c) => row.replaceChildren(...SOUNDS.map((x) => h(`button.chip${x.id === c ? '.on' : ''}`, { type: 'button', onclick: () => { onPick(x.id); draw(x.id); } }, x.id === 'off' ? icon('volume', 14) : icon('music', 14), x.label)));
  draw(current);
  return row;
}

function workingOn() {
  const s = store.state;
  const box = h('div.stack.sm', { style: 'width:100%;max-width:440px;margin:0 auto' });
  const select = h('select', { 'aria-label': 'What are you working on?' });
  const open = s.tasks.filter((t) => !t.done);
  select.append(h('option', { value: '' }, 'Open focus, no task'));
  const goals = seasonGoals(s);
  goals.forEach((g) => {
    const list = open.filter((t) => t.goalId === g.id);
    if (list.length) select.append(h('optgroup', { label: g.title }, list.map((t) => h('option', { value: t.id, selected: t.id === sel.taskId }, t.title))));
  });
  const loose = open.filter((t) => !t.goalId || !goals.some((g) => g.id === t.goalId));
  if (loose.length) select.append(h('optgroup', { label: 'No goal' }, loose.map((t) => h('option', { value: t.id, selected: t.id === sel.taskId }, t.title))));
  const chips = h('div.chip-row', { style: 'justify-content:center' });
  const drawChips = () => chips.replaceChildren(...goals.map((g) => h(`button.chip${sel.goalId === g.id ? '.on' : ''}`, { type: 'button', style: { '--c': goalColor(g) }, onclick: () => { sel.goalId = sel.goalId === g.id ? null : g.id; drawChips(); } }, h('i.dot'), g.title)));
  drawChips();
  select.addEventListener('change', () => {
    sel.taskId = select.value || null;
    const t = open.find((x) => x.id === sel.taskId);
    if (t) { sel.goalId = t.goalId || null; if (t.est && t.est <= 120 && !sel.userSetMins) sel.mins = Math.max(10, t.est); }
    drawChips();
  });
  box.append(select, goals.length ? chips : null);
  return box;
}

function idle() {
  const s = store.state;
  const st = s.settings;
  if (!sel.mins) sel.mins = st.focusLen;
  if (!sel.sound) sel.sound = st.sound;
  const todayMin = dayFocusMinutes(s, today());
  const todays = s.sessions.filter((x) => tsToYmd(x.start) === today());
  const avgQ = todays.length ? Math.round(sum(todays, (x) => x.quality) / todays.length) : null;
  const timeEl = h('div.time', fmtClock(sel.mins * 60));
  const d = dial(0);
  d.append(h('div', { style: 'position:relative;text-align:center' }, timeEl, h('div.lbl', 'Ready when you are')));
  const presets = h('div.preset-row');
  const drawPresets = () => presets.replaceChildren(...[15, 25, 50, 90].map((m) => h(`button.chip${sel.mins === m ? '.on' : ''}`, { type: 'button', onclick: () => { sel.mins = m; sel.userSetMins = true; timeEl.textContent = fmtClock(m * 60); drawPresets(); } }, `${m} min`)), stepper(sel.mins, { min: 5, max: 240, step: 5, unit: 'm', onChange: (v) => { sel.mins = v; sel.userSetMins = true; timeEl.textContent = fmtClock(v * 60); drawPresets(); } }));
  drawPresets();

  const rateLast = (() => {
    const last = s.sessions.filter((x) => x.energy == null && Date.now() - x.end < 40 * 60000).at(-1);
    if (!last) return null;
    return h('div.card.tight', { style: 'width:100%;max-width:440px' }, h('p', { style: 'margin-bottom:10px' }, `How did the last ${last.actualMin} minutes feel?`), energyButtons((v) => { A.updateSession(last.id, { energy: v }); toast('Thanks, that sharpens your insights'); }));
  })();

  const recent = s.sessions.slice(-5).reverse();
  return h('div.focus-stage', h('div.focus-wrap',
    h('div', h('h1', { style: 'font-size:30px' }, 'Focus'), h('p.muted', { style: 'margin-top:6px' }, 'One thing, one block, no tabs.')),
    d, presets, workingOn(),
    h('div', h('p.faint', { style: 'font-size:13px;margin-bottom:8px' }, 'Background sound'), soundRow(sel.sound, (v) => { sel.sound = v; if (v !== 'off') { ambient.start(v, st.volume); setTimeout(() => !focus.active && ambient.stop(), 2500); } else ambient.stop(); })),
    h('div.focus-controls', h('button.round-btn.main', { type: 'button', 'aria-label': 'Start focus session', onclick: () => {
      focus.start({ plannedMin: sel.mins, taskId: sel.taskId, goalId: sel.goalId, sound: sel.sound, volume: st.volume });
      store.update((x) => { x.settings.sound = sel.sound; }, { silent: true });
    } }, icon('play', 30)), h('button.round-btn', { type: 'button', title: 'Take a break instead', 'aria-label': 'Start a break', onclick: () => focus.start({ plannedMin: st.breakLen, mode: 'break', sound: 'off' }) }, icon('coffee', 24))),
    rateLast,
    h('div.card', { style: 'width:100%;text-align:left' },
      h('div.grid3', h('div.stat', h('span.num', fmtHours(todayMin) || '0h'), h('span.lbl', 'focused today')), h('div.stat', h('span.num', todays.length), h('span.lbl', 'sessions')), h('div.stat', h('span.num', avgQ ?? '—'), h('span.lbl', 'avg focus quality'))),
      recent.length > 0 && h('div', { style: 'margin-top:18px' }, h('b', 'Recent sessions'), recent.map((x) => {
        const g = goalById(s, x.goalId);
        const t = s.tasks.find((y) => y.id === x.taskId);
        return h('div.task', h('i.dot', { style: { '--c': g ? goalColor(g) : 'var(--text-3)' } }), h('span.title', t ? t.title : g ? g.title : 'Open focus'), h('span.meta', `${fmtDur(x.actualMin)} · ${dayLabel(tsToYmd(x.start))} ${fmtTime(tsToMins(x.start))}`), pill(`${qualityLabel(x.quality)} ${x.quality}`, x.quality >= 65 ? 'ok' : x.quality >= 40 ? 'warn' : 'bad'));
      })))));
}

function energyButtons(onPick) {
  const wrap = h('div');
  const labels = ['Drained', 'Low', 'Okay', 'Good', 'Energised'];
  const row = h('div.rating');
  [1, 2, 3, 4, 5].forEach((v) => row.append(h('button', { type: 'button', title: labels[v - 1], 'aria-label': labels[v - 1], onclick: () => { row.querySelectorAll('button').forEach((b) => b.classList.remove('on')); row.children[v - 1].classList.add('on'); cap.textContent = labels[v - 1]; onPick(v); } }, v)));
  const cap = h('p.faint', { style: 'text-align:center;margin-top:8px;font-size:13px' }, 'From drained to energised');
  wrap.append(row, cap);
  return wrap;
}

function live() {
  const s = store.state;
  const a = focus.active;
  const isBreak = a.mode === 'break';
  const g = goalById(s, a.goalId);
  const task = a.taskId && s.tasks.find((t) => t.id === a.taskId);
  const d = dial(focus.progress(a), `${a.pausedAt ? 'paused' : 'running'}${isBreak ? ' break' : ''}`);
  const time = h('div.time', fmtClock(focus.remainingSec(a)));
  d.append(h('div', { style: 'position:relative;text-align:center' }, time, h('div.lbl', isBreak ? 'Step away from the screen' : task ? task.title : g ? g.title : 'Deep focus')));
  const stats = h('div.live-stats');
  const drawStats = () => {
    const cur = focus.active;
    if (!cur) return;
    stats.replaceChildren(h('span', 'Elapsed ', h('b', fmtClock(focus.elapsedMs(cur) / 1000))), !isBreak && h('span', 'Distractions ', h('b', cur.distractions)), !isBreak && h('span', 'Pauses ', h('b', cur.pauses)));
  };
  drawStats();
  const page = h(`div.focus-stage.live`, h('div.focus-wrap',
    g && h('div.row', { style: 'justify-content:center' }, h('i.dot', { style: { '--c': goalColor(g) } }), h('span.muted', g.title)),
    d, stats,
    h('div.focus-controls',
      h('button.round-btn', { type: 'button', title: 'End session', 'aria-label': 'End session', onclick: () => { if (focus.elapsedMs(a) < 60000) { focus.finish(false); toast('Session discarded, under a minute'); } else focus.finish(false); } }, icon('stop', 22)),
      h('button.round-btn.main', { type: 'button', 'aria-label': a.pausedAt ? 'Resume' : 'Pause', onclick: () => (a.pausedAt ? focus.resume() : focus.pause()) }, icon(a.pausedAt ? 'play' : 'pause', 30)),
      !isBreak ? h('button.round-btn', { type: 'button', title: 'I got distracted', 'aria-label': 'Log a distraction', onclick: (e) => { focus.distract(); drawStats(); e.currentTarget.animate([{ transform: 'scale(.9)' }, { transform: 'scale(1)' }], { duration: 160 }); } }, icon('bell', 22)) : h('button.round-btn', { type: 'button', title: 'Skip break', 'aria-label': 'Skip break', onclick: () => focus.finish(false) }, icon('arrow', 22))),
    !isBreak && (s.settings.blocklist || []).length > 0 && h('div.shield', h('span', 'Not now:'), ...s.settings.blocklist.slice(0, 8).map((d) => h('span.chip', d))),
    !isBreak && h('p.faint', { style: 'font-size:13px' }, 'Tap the bell when your attention slips. It makes your quality score honest.'),
    !isBreak && soundRow(a.sound || 'off', (v) => { a.sound = v; if (v === 'off') ambient.stop(); else ambient.start(v, s.settings.volume); }),
    h('button.btn.ghost.sm', { type: 'button', onclick: () => { document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen?.().catch(() => {}); } }, icon('expand', 15), 'Full screen')));
  page.update = () => {
    const cur = focus.active;
    if (!cur) return;
    time.textContent = fmtClock(focus.remainingSec(cur));
    d.setOffset(focus.progress(cur));
    drawStats();
  };
  return page;
}

function openWrapUp(res) {
  const { record, active } = res;
  const s = store.state;
  if (active.mode === 'break') {
    toast('Break is over. Ready for another block?');
    return;
  }
  if (!record) return;
  const task = record.taskId && s.tasks.find((t) => t.id === record.taskId && !t.done);
  const state = { energy: null, note: '', complete: false };
  const todayCount = s.sessions.filter((x) => tsToYmd(x.start) === today()).length;
  const longBreak = todayCount % 4 === 0;
  const note = h('textarea', { placeholder: 'Anything to remember? (optional)', style: 'min-height:64px' });
  modal({
    title: res.completed ? 'Session complete' : 'Session saved',
    body: h('div.stack', { style: 'text-align:center' },
      h('div', h('div.quality-badge', record.quality), h('p.muted', `${qualityLabel(record.quality)} focus over ${fmtDur(record.actualMin)}`), h('p.faint', { style: 'font-size:13px' }, `${record.distractions} distraction${record.distractions === 1 ? '' : 's'}, ${record.pauses} pause${record.pauses === 1 ? '' : 's'}${record.tabAways ? `, left the tab ${record.tabAways}×` : ''}`)),
      h('div', h('p', { style: 'margin-bottom:10px;font-weight:600' }, 'How do you feel?'), energyButtons((v) => { state.energy = v; })),
      note,
      task && h('label.row', { style: 'gap:10px;justify-content:center' }, h('input', { type: 'checkbox', onchange: (e) => { state.complete = e.target.checked; } }), `Mark “${task.title}” complete`)),
    actions: [
      { label: `Take a ${longBreak ? s.settings.longBreakLen : s.settings.breakLen} min break`, icon: 'coffee', kind: 'primary', onClick: () => { save(); setTimeout(() => focus.start({ plannedMin: longBreak ? s.settings.longBreakLen : s.settings.breakLen, mode: 'break', sound: 'off' }), 100); } },
      { label: 'Done', onClick: save },
    ],
    onClose: () => {},
  });
  function save() {
    const patch = {};
    if (state.energy) patch.energy = state.energy;
    if (note.value.trim()) patch.note = note.value.trim();
    if (Object.keys(patch).length) A.updateSession(record.id, patch);
    if (state.complete && task) A.toggleTask(task.id);
    if (record.blockId && !record.blockId.startsWith('r:')) {
      const b = s.blocks.find((x) => x.id === record.blockId);
      if (b && !b.done && record.actualMin >= b.dur * 0.7) A.updateBlock(b.id, { done: true });
    }
  }
}

export function render(root) {
  const page = h('div.page.fill');
  root.append(page);
  let cur = null;
  const draw = () => {
    cur = focus.active ? live() : idle();
    page.replaceChildren(cur);
    page.parentElement && (page.parentElement.scrollTop = 0);
  };
  draw();
  const offs = [
    focus.on('change', draw),
    focus.on('tick', () => cur && cur.update && cur.update()),
    focus.on('complete', (res) => openWrapUp(res)),
  ];
  return () => offs.forEach((f) => f());
}
