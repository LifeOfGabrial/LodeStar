// Settings: appearance, your day, focus defaults, distraction shield and your data.

import { h, toInputTime, fromInputTime, uid } from '../util.js';
import { icon } from '../icons.js';
import { store, defaultState, exportBackup } from '../store.js';
import { A } from '../actions.js';
import { ACCENTS } from '../accents.js';
import { SOUNDS, ambient } from '../sound.js';
import { modal, field, segmented, stepper, toast, confirmBox } from '../ui.js';
import { applyTheme } from '../app.js';
import { demoState } from '../demo.js';

const set = (patch, opts) => store.update((s) => Object.assign(s.settings, patch), opts);

function toggle(label, desc, value, onChange) {
  return h('label.row', { style: 'justify-content:space-between;gap:20px;padding:6px 0;cursor:pointer' }, h('div', h('div', { style: 'font-weight:600' }, label), desc && h('div.hint', desc)), h('input', { type: 'checkbox', checked: value, onchange: (e) => onChange(e.target.checked) }));
}

function section(title, desc, ...kids) {
  return h('div.card', h('h3', title), desc && h('p.muted', { style: 'margin:2px 0 16px' }, desc), h('div.stack', ...kids));
}

export function render(root) {
  const safety = store.mode === 'server' ? 'A snapshot is saved first.' : 'Download a backup first if you want to keep your current data.';
  const s = store.state;
  const st = s.settings;
  const page = h('div.page');
  root.append(page);
  page.append(h('div.page-head', h('div', h('h1', 'Settings'), h('p.sub', 'Make it fit the way you work.'))));
  const col = h('div.stack', { style: 'max-width:760px;gap:20px' });
  page.append(col);

  col.append(section('You', null, field('Your name', h('input', { type: 'text', value: st.name, placeholder: 'What should we call you?', oninput: (e) => set({ name: e.target.value }, { silent: true }) }))));

  const swatches = h('div.swatches');
  const drawSw = () => swatches.replaceChildren(...Object.entries(ACCENTS).map(([k, a]) => h(`button.swatch${st.accent === k ? '.on' : ''}`, { type: 'button', title: a.label, 'aria-label': a.label, style: { '--c': a.dark.hex }, onclick: () => { set({ accent: k }, { silent: true }); applyTheme(); drawSw(); } })));
  drawSw();
  col.append(section('Appearance', null,
    field('Theme', segmented([{ label: 'Dark', value: 'dark', icon: 'moon' }, { label: 'Light', value: 'light', icon: 'sun' }, { label: 'Match system', value: 'auto' }], st.theme, (v) => { set({ theme: v }, { silent: true }); applyTheme(); })),
    field('Accent color', swatches),
    toggle('24 hour clock', 'Show 18:30 instead of 6:30pm', st.h24, (v) => { set({ h24: v }, { silent: true }); applyTheme(); })));

  const wake = h('input', { type: 'time', value: toInputTime(st.wake), onchange: (e) => set({ wake: fromInputTime(e.target.value) }) });
  const sleep = h('input', { type: 'time', value: toInputTime(st.sleep % 1440), onchange: (e) => { const m = fromInputTime(e.target.value); set({ sleep: m === 0 ? 1440 : m }); } });
  col.append(section('Your day', 'The planner only schedules inside this window, and capacity maths uses it.',
    h('div.grid2', field('Wake up', wake), field('Wind down', sleep)),
    field('When do you focus best?', segmented([{ label: 'Morning', value: 'morning' }, { label: 'Afternoon', value: 'afternoon' }, { label: 'Evening', value: 'evening' }], st.peak, (v) => set({ peak: v }, { silent: true })), 'Core goals get blocks in this window first.'),
    h('div.grid2', field('Most focused work per day', stepper(st.dayCapH, { min: 2, max: 12, step: 0.5, unit: 'h', onChange: (v) => set({ dayCapH: v }, { silent: true }) }), 'The auto planner stops adding blocks past this.'),
      field('Week starts on', segmented([{ label: 'Monday', value: 1 }, { label: 'Sunday', value: 0 }], st.weekStart, (v) => { set({ weekStart: v }); applyTheme(); })))));

  const vol = h('input', { type: 'range', min: 0, max: 1, step: 0.05, value: st.volume, oninput: (e) => { set({ volume: +e.target.value }, { silent: true }); ambient.setVolume(+e.target.value); } });
  col.append(section('Focus', null,
    h('div.grid3', field('Focus session', stepper(st.focusLen, { min: 5, max: 180, step: 5, unit: 'm', onChange: (v) => set({ focusLen: v }, { silent: true }) })), field('Short break', stepper(st.breakLen, { min: 3, max: 30, step: 1, unit: 'm', onChange: (v) => set({ breakLen: v }, { silent: true }) })), field('Long break', stepper(st.longBreakLen, { min: 10, max: 60, step: 5, unit: 'm', onChange: (v) => set({ longBreakLen: v }, { silent: true }) }))),
    field('Default background sound', h('select', { onchange: (e) => set({ sound: e.target.value }, { silent: true }) }, SOUNDS.map((x) => h('option', { value: x.id, selected: x.id === st.sound }, x.label)))),
    field('Volume', vol),
    toggle('Notify me when a session ends', 'Uses a browser notification, which asks permission the first time.', st.notify, (v) => { set({ notify: v }, { silent: true }); if (v && 'Notification' in window && Notification.permission === 'default') Notification.requestPermission(); }),
    toggle('Count leaving the tab as a distraction', 'Lowers focus quality when you switch away for more than a few seconds.', st.trackTabAway, (v) => set({ trackTabAway: v }, { silent: true }))));

  // Distraction shield
  const list = h('div.chip-row');
  const input = h('input', { type: 'text', placeholder: 'youtube.com, reddit.com, Discord', 'aria-label': 'Add a distraction' });
  const drawList = () => {
    list.replaceChildren(...(store.state.settings.blocklist || []).map((d) => h('span.chip', d, h('button.icon-btn', { type: 'button', style: 'width:22px;height:22px', 'aria-label': `Remove ${d}`, onclick: () => { set({ blocklist: store.state.settings.blocklist.filter((x) => x !== d) }, { silent: true }); drawList(); } }, icon('x', 12)))));
    if (!list.children.length) list.append(h('span.faint', 'Nothing yet.'));
  };
  const add = () => {
    const v = input.value.trim();
    if (!v || (store.state.settings.blocklist || []).includes(v)) return;
    set({ blocklist: [...(store.state.settings.blocklist || []), v] }, { silent: true });
    input.value = '';
    drawList();
  };
  input.addEventListener('keydown', (e) => e.key === 'Enter' && add());
  drawList();
  col.append(section('Distraction shield', 'A web page cannot close other apps, so Lodestar does the next best thing. Your list appears in every focus session as a reminder, and you can turn the websites into a real block.',
    h('div.row', input, h('button.btn', { type: 'button', onclick: add }, 'Add')), list,
    h('div.row.wrap', h('button.btn.sm', { type: 'button', onclick: () => {
      const sites = (store.state.settings.blocklist || []).filter((d) => /\./.test(d) && !/\s/.test(d)).map((d) => d.replace(/^https?:\/\//, '').replace(/\/.*$/, '').replace(/^www\./, ''));
      if (!sites.length) return toast('Add a website like youtube.com first');
      const text = sites.flatMap((d) => [`0.0.0.0 ${d}`, `0.0.0.0 www.${d}`]).join('\n');
      navigator.clipboard?.writeText(text).then(() => toast('Hosts file lines copied'), () => toast('Could not copy, select the text manually'));
    } }, icon('shield', 14), 'Copy hosts file lines'), h('span.hint', 'Paste into your hosts file to block those sites system wide, and remove them to unblock.'))));

  // Data
  const fileInput = h('input', { type: 'file', accept: 'application/json,.json', style: 'display:none', onchange: async (e) => {
    const f = e.target.files[0];
    if (!f) return;
    try {
      const data = JSON.parse(await f.text());
      if (!data || typeof data !== 'object' || !Array.isArray(data.goals) || !Array.isArray(data.tasks)) throw new Error('shape');
      if (await confirmBox(`Replace everything with this backup? ${safety}`, { confirm: 'Import', kind: 'primary', title: 'Import backup' })) {
        await fetch('/api/backup', { method: 'POST' }).catch(() => {});
        store.replace({ ...defaultState(), ...data });
        applyTheme();
        toast('Backup imported');
      }
    } catch (err) { toast('That file is not a Lodestar backup'); }
  } });
  col.append(section('Your data', store.mode === 'server' ? 'Everything lives in a single file on this computer. Nothing is sent anywhere.' : 'Everything lives on this device only, and nothing is sent anywhere. Download a backup now and then, because clearing your browser data erases it.',
    h('div.row.wrap',
      h('button.btn', { type: 'button', onclick: exportBackup }, icon('download', 16), 'Download backup'),
      h('button.btn', { type: 'button', onclick: () => fileInput.click() }, icon('upload', 16), 'Import backup'),
      store.mode === 'server' && h('button.btn', { type: 'button', onclick: async () => { try { const r = await (await fetch('/api/backup', { method: 'POST' })).json(); toast(r.backup ? 'Snapshot saved in data/backups' : 'Nothing to back up yet'); } catch (e) { toast('Backups need the Python server running'); } } }, icon('history', 16), 'Snapshot now'), fileInput),
    h('div.row.wrap',
      h('button.btn', { type: 'button', onclick: async () => { if (await confirmBox(`Replace your data with sample data so you can explore every screen? ${safety}`, { confirm: 'Load sample', kind: 'primary', title: 'Load sample data' })) { await fetch('/api/backup', { method: 'POST' }).catch(() => {}); store.replace(demoState()); applyTheme(); toast('Sample data loaded'); } } }, icon('sparkles', 16), 'Load sample data'),
      h('button.btn.danger', { type: 'button', onclick: async () => { if (await confirmBox(`This erases all goals, tasks, sessions and notes. ${safety}`, { confirm: 'Erase everything', title: 'Start over' })) { await fetch('/api/backup', { method: 'POST' }).catch(() => {}); store.replace(defaultState()); applyTheme(); location.hash = '#/today'; } } }, icon('trash', 16), 'Start over'))));

  col.append(section('Shortcuts', null, h('div.stack.sm', [['Ctrl or ⌘ + K', 'Search and jump anywhere'], ['N', 'New task'], ['F', 'Open focus'], ['/', 'Search'], ['Drag on the calendar', 'Create a block'], ['Drag a block edge', 'Resize it']].map(([k, d]) => h('div.row', h('kbd', k), h('span.muted', d))))));
  col.append(section('Coach', null, h('p.muted', 'No AI coach is connected yet. All the suggestions you see are plain rules that run on your own data, so a coach can be added later without changing how anything is stored.')));
}
