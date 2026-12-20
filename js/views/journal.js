// Journal: daily rituals, free writing, brain dump and notes for your future coach.

import { h, today, addDays, longDate, fmtDur, fmtHours, tsToYmd, shortDate, sum, uid } from '../util.js';
import { icon } from '../icons.js';
import { store } from '../store.js';
import { A } from '../actions.js';
import { nav } from '../nav.js';
import { blocksFor, dayFocusMinutes, goalById, goalColor, seasonGoals, TIERS } from '../engine.js';
import { modal, field, toast, emptyState, segmented, confirmBox } from '../ui.js';
import { openGoalModal } from './goals.js';

let tab = 'journal';

const MOODS = ['Rough', 'Low', 'Okay', 'Good', 'Great'];

function moodRow(value, onPick) {
  const row = h('div.rating');
  const paint = (v) => [...row.children].forEach((b, i) => b.classList.toggle('on', i + 1 === v));
  [1, 2, 3, 4, 5].forEach((v) => row.append(h('button', { type: 'button', title: MOODS[v - 1], 'aria-label': MOODS[v - 1], onclick: () => { paint(v); onPick(v); } }, v)));
  paint(value);
  return row;
}

export function openMorning() {
  const s = store.state;
  const date = today();
  const r = s.ritual[date] || {};
  const pri = [...(r.priorities || ['', '', ''])];
  while (pri.length < 3) pri.push('');
  const state = { energy: r.startEnergy || null };
  const inputs = [0, 1, 2].map((i) => h('input', { type: 'text', value: pri[i], placeholder: i === 0 ? 'The one thing that would make today a win' : 'Another thing that matters', 'aria-label': `Priority ${i + 1}` }));

  const suggest = () => {
    const picks = [];
    const goals = seasonGoals(s).slice().sort((a, b) => TIERS[a.tier].order - TIERS[b.tier].order);
    const open = s.tasks.filter((t) => !t.done);
    const dueNow = open.filter((t) => t.due && t.due <= date).sort((a, b) => (b.priority || 0) - (a.priority || 0) || a.due.localeCompare(b.due));
    dueNow.slice(0, 2).forEach((t) => picks.push(t.title));
    for (const g of goals) {
      if (picks.length >= 3) break;
      const t = open.find((x) => x.goalId === g.id && !picks.includes(x.title));
      if (t) picks.push(t.title);
    }
    inputs.forEach((el, i) => { if (!el.value.trim() && picks[i]) el.value = picks[i]; });
  };

  const yesterday = addDays(date, -1);
  const missed = blocksFor(s, yesterday).filter((b) => b.kind === 'work' && !b.done && b.goalId);
  const todayBlocks = blocksFor(s, date).filter((b) => b.kind !== 'event');
  const planned = sum(todayBlocks, (b) => b.dur);

  modal({
    title: 'Plan your day',
    size: 'lg',
    body: h('div.stack',
      h('p.muted', `${longDate(date)}. ${todayBlocks.length ? `${todayBlocks.length} blocks planned, ${fmtHours(planned)} in total.` : 'Nothing is scheduled yet.'}`),
      missed.length > 0 && h('div.signal.warn', h('div.sig-ico', icon('flag', 17)), h('div', h('h4', `${missed.length} block${missed.length > 1 ? 's' : ''} slipped yesterday`), h('p', missed.map((b) => b.title).join(', ')), h('button.btn.sm', { type: 'button', onclick: () => { missed.forEach((b) => A.updateBlock(b.id, { date })); toast('Moved to today'); } }, 'Move them to today'))),
      field('How are you starting the day?', moodRow(state.energy, (v) => { state.energy = v; })),
      h('div.stack.sm', h('div.row', h('span.field-label', 'The three that matter'), h('div.spacer'), h('button.btn.sm.ghost', { type: 'button', onclick: suggest }, icon('wand', 14), 'Suggest from my goals')), ...inputs.map((el, i) => h('div.priority', h('span.n', i + 1), el))),
      h('p.faint', 'Pick fewer than you think. Three finished beat ten started.')),
    actions: [{ label: 'Skip' }, { label: 'Start the day', kind: 'primary', icon: 'sun', onClick: () => {
      A.setRitual(date, { priorities: inputs.map((i) => i.value.trim()), morning: true, startEnergy: state.energy });
      toast('Day planned');
    } }],
  });
}

export function openEvening() {
  const s = store.state;
  const date = today();
  const r = s.ritual[date] || {};
  const state = { rating: r.rating || null };
  const blocks = blocksFor(s, date).filter((b) => b.kind !== 'event');
  const done = blocks.filter((b) => b.done).length;
  const doneTasks = s.tasks.filter((t) => t.done && t.doneAt && tsToYmd(t.doneAt) === date);
  const leftovers = s.tasks.filter((t) => !t.done && t.due && t.due <= date);
  const moveIds = new Set(leftovers.map((t) => t.id));
  const well = h('textarea', { value: r.well || '', placeholder: 'A win, a good session, something small that went right', style: 'min-height:64px' });
  const blocker = h('textarea', { value: r.blocker || '', placeholder: 'What pulled you off course, and what could you change?', style: 'min-height:64px' });
  const first = h('input', { type: 'text', placeholder: 'The first thing to do tomorrow morning', value: r.tomorrow || '' });

  modal({
    title: 'Close your day',
    size: 'lg',
    body: h('div.stack',
      h('div.grid3',
        h('div.stat', h('span.num', fmtHours(dayFocusMinutes(s, date)) || '0h'), h('span.lbl', 'focused')),
        h('div.stat', h('span.num', `${done}/${blocks.length}`), h('span.lbl', 'blocks done')),
        h('div.stat', h('span.num', doneTasks.length), h('span.lbl', 'tasks finished'))),
      field('How was the day overall?', moodRow(state.rating, (v) => { state.rating = v; })),
      field('What went well', well), field('What got in the way', blocker), field('Tomorrow’s first move', first),
      leftovers.length > 0 && field(`Unfinished, ${leftovers.length}`, h('div.stack.sm', ...leftovers.slice(0, 8).map((t) => h('label.row', { style: 'gap:10px' }, h('input', { type: 'checkbox', checked: true, onchange: (e) => (e.target.checked ? moveIds.add(t.id) : moveIds.delete(t.id)) }), t.title))), 'Ticked tasks move to tomorrow. Untick to leave them as they are.')),
    actions: [{ label: 'Not tonight' }, { label: 'Close the day', icon: 'moon', kind: 'primary', onClick: () => {
      const tomorrow = addDays(date, 1);
      moveIds.forEach((id) => A.updateTask(id, { due: tomorrow }));
      if (first.value.trim() && first.value.trim() !== r.tomorrow) A.addTask({ title: first.value.trim(), due: tomorrow, priority: 2 });
      const text = [well.value.trim() && `Went well: ${well.value.trim()}`, blocker.value.trim() && `In the way: ${blocker.value.trim()}`].filter(Boolean).join('\n');
      store.update((st) => {
        st.ritual[date] = { ...(st.ritual[date] || {}), evening: true, rating: state.rating, well: well.value.trim(), blocker: blocker.value.trim(), tomorrow: first.value.trim() };
        if (text) {
          const existing = st.journal.find((j) => j.id === st.ritual[date].entryId);
          if (existing) { existing.text = text; existing.mood = state.rating; }
          else { const id = uid(); st.ritual[date].entryId = id; st.journal.unshift({ id, ts: Date.now(), text, mood: state.rating, kind: 'evening' }); }
        }
      });
      toast('Day closed. Rest well.');
    } }],
  });
}

function journalTab(box) {
  const s = store.state;
  const st = { mood: null };
  const text = h('textarea', { placeholder: 'What is on your mind? Write freely, nobody is grading it.', 'aria-label': 'New entry', style: 'min-height:120px' });
  const composer = h('div.card', h('div.stack', text, h('div.row', moodRow(null, (v) => { st.mood = v; }), h('div.spacer'), h('button.btn.primary', { type: 'button', onclick: () => {
    if (!text.value.trim()) return text.focus();
    store.update((x) => x.journal.unshift({ id: uid(), ts: Date.now(), text: text.value.trim(), mood: st.mood, kind: 'note' }));
    toast('Saved to your journal');
  } }, 'Save entry'))));
  box.append(composer);
  if (!s.journal.length) { box.append(h('div.card', emptyState('journal', 'Your journal is empty', 'Close a day to log what went well, or write whatever you like above.'))); return; }
  s.journal.slice(0, 60).forEach((j) => box.append(h('div.entry',
    h('div.row', h('time', `${shortDate(tsToYmd(j.ts))} · ${new Date(j.ts).toTimeString().slice(0, 5)}`), j.kind === 'evening' && h('span.pill', 'Evening review'), j.mood && h('span.pill', MOODS[j.mood - 1]), h('div.spacer'), h('button.icon-btn', { type: 'button', 'aria-label': 'Delete entry', onclick: async () => { if (await confirmBox('Delete this entry?')) store.update((x) => { x.journal = x.journal.filter((e) => e.id !== j.id); }); } }, icon('trash', 15))),
    h('p', j.text))));
}

function dumpTab(box) {
  const s = store.state;
  const text = h('textarea', { placeholder: 'Everything swirling in your head, one thing per line. Sort it out later.', style: 'min-height:130px', 'aria-label': 'Brain dump' });
  box.append(h('div.card', h('div.stack', text, h('div.row', h('span.faint', 'Each line becomes its own item.'), h('div.spacer'), h('button.btn.primary', { type: 'button', onclick: () => {
    const lines = text.value.split('\n').map((l) => l.trim()).filter(Boolean);
    if (!lines.length) return text.focus();
    lines.reverse().forEach((l) => A.dump(l));
    toast(`Captured ${lines.length}`);
  } }, 'Capture')))));
  if (!s.braindump.length) { box.append(h('div.card', emptyState('inbox', 'Nothing in the inbox', 'Start of a season, or a busy head? Dump it all here, then turn each line into a task or a goal.'))); return; }
  box.append(h('div.card.tight', s.braindump.map((d) => h('div.task',
    h('span.title', { style: 'white-space:normal' }, d.text),
    h('span.row-actions', { style: 'opacity:1' },
      h('button.btn.sm', { type: 'button', onclick: () => { A.addTask({ title: d.text }); A.removeDump(d.id); toast('Moved to tasks'); } }, 'Task'),
      h('button.btn.sm', { type: 'button', onclick: () => { openGoalModal(null, { title: d.text }); } }, 'Goal'),
      h('button.icon-btn', { type: 'button', 'aria-label': 'Discard', onclick: () => A.removeDump(d.id) }, icon('x', 15)))))));
}

function memoryTab(box) {
  const s = store.state;
  const text = h('input', { type: 'text', placeholder: 'I focus best before 11. Exams start 12 January. Never schedule me on Sundays.', 'aria-label': 'Note to remember' });
  const add = () => {
    if (!text.value.trim()) return;
    store.update((x) => x.memory.unshift({ id: uid(), text: text.value.trim(), ts: Date.now() }));
  };
  text.addEventListener('keydown', (e) => e.key === 'Enter' && add());
  box.append(h('div.card', h('p.muted', { style: 'margin-bottom:12px' }, 'Short facts about how you work and what is coming up. Your planner rules do not use these yet, they are stored so a coach can read them once you add one.'), h('div.row', text, h('button.btn.primary', { type: 'button', onclick: add }, 'Remember'))));
  if (!s.memory.length) return;
  box.append(h('div.card.tight', s.memory.map((m) => h('div.task', icon('bulb', 16), h('span.title', { style: 'white-space:normal' }, m.text), h('button.icon-btn', { type: 'button', 'aria-label': 'Forget', onclick: () => store.update((x) => { x.memory = x.memory.filter((e) => e.id !== m.id); }) }, icon('x', 15))))));
}

export function render(root) {
  const page = h('div.page');
  root.append(page);
  const s = store.state;
  const ritual = s.ritual[today()] || {};
  page.append(h('div.page-head', h('div', h('h1', 'Journal'), h('p.sub', 'Think on paper, close the loop on each day.')), h('div.head-actions', h('button.btn', { type: 'button', onclick: openMorning }, icon('sun', 16), ritual.morning ? 'Revisit morning plan' : 'Plan my day'), h('button.btn', { type: 'button', onclick: openEvening }, icon('moon', 16), ritual.evening ? 'Revisit evening review' : 'Close my day'))));
  const tabs = h('div.tabs');
  [['journal', 'Journal'], ['dump', `Brain dump${s.braindump.length ? ` (${s.braindump.length})` : ''}`], ['memory', 'Notes to remember']].forEach(([id, label]) => tabs.append(h(`button${tab === id ? '.on' : ''}`, { type: 'button', onclick: () => { tab = id; root.replaceChildren(); render(root); } }, label)));
  const body = h('div.paper');
  page.append(tabs, body);
  if (tab === 'journal') journalTab(body);
  else if (tab === 'dump') dumpTab(body);
  else memoryTab(body);
}
