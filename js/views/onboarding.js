// First run: name, your day, a brain dump, then shape it into a season of goals.

import { h, today, toInputTime, fromInputTime, uid, sum } from '../util.js';
import { icon } from '../icons.js';
import { store } from '../store.js';
import { A } from '../actions.js';
import { TIERS } from '../engine.js';
import { segmented, stepper, field, toast } from '../ui.js';
import { demoState } from '../demo.js';
import { applyTheme } from '../app.js';

export function render(root, { done }) {
  const st = store.state.settings;
  const draft = { name: st.name, wake: st.wake, sleep: st.sleep, peak: st.peak, dump: '', goals: [], season: 'My first season', days: 90 };
  let step = 0;
  const wrap = h('div.onboard');
  root.append(wrap);

  const finish = () => {
    const goals = draft.goals.filter((g) => g.title.trim());
    store.update((s) => {
      Object.assign(s.settings, { name: draft.name.trim(), wake: draft.wake, sleep: draft.sleep, peak: draft.peak });
      s.onboarded = true;
    }, { silent: true });
    A.createSeason({ name: draft.season.trim() || 'My first season', start: today(), days: draft.days });
    goals.forEach((g, i) => A.addGoal({ title: g.title.trim(), tier: g.tier, hours: g.hours, color: (i % 8) + 1 }));
    toast('Your season has begun');
    done();
  };

  const shell = (title, sub, body, actions) => {
    wrap.replaceChildren(h('div.onboard-card',
      h('div.steps', [0, 1, 2, 3].map((i) => h(`i${i <= step ? '.on' : ''}`))),
      h('div', h('h1', title), sub && h('p.muted', { style: 'margin-top:12px;font-size:17px;max-width:560px' }, sub)),
      body, h('div.row', actions)));
  };
  const next = (label = 'Continue') => h('button.btn.primary.lg', { type: 'button', onclick: () => { step++; draw(); } }, label, icon('arrow', 18));
  const back = () => h('button.btn.ghost', { type: 'button', onclick: () => { step--; draw(); } }, 'Back');

  const draw = () => {
    if (step === 0) {
      const name = h('input', { type: 'text', value: draft.name, placeholder: 'Your first name', 'aria-label': 'Your name', oninput: (e) => { draft.name = e.target.value; } });
      name.addEventListener('keydown', (e) => e.key === 'Enter' && (step++, draw()));
      shell('Make every day count toward something bigger.', 'Lodestar helps you decide what to work towards, when to do it, and whether it is working. It takes about three minutes to set up.',
        h('div.stack', { style: 'max-width:420px' }, field('What should we call you?', name)),
        [next('Let’s begin'), h('button.btn.ghost', { type: 'button', onclick: () => { store.replace(demoState()); applyTheme(); done(); } }, 'Explore with sample data')]);
      setTimeout(() => name.focus(), 50);
    } else if (step === 1) {
      const wake = h('input', { type: 'time', value: toInputTime(draft.wake), onchange: (e) => { draft.wake = fromInputTime(e.target.value); } });
      const sleep = h('input', { type: 'time', value: toInputTime(draft.sleep % 1440), onchange: (e) => { const m = fromInputTime(e.target.value); draft.sleep = m === 0 ? 1440 : m; } });
      shell('Shape your day', 'Plans fail when they pretend you have 24 free hours. Tell us when your day starts and ends, and when your head is clearest.',
        h('div.stack', { style: 'max-width:520px' }, h('div.grid2', field('I wake up at', wake), field('I wind down at', sleep)), field('I focus best in the', segmented([{ label: 'Morning', value: 'morning' }, { label: 'Afternoon', value: 'afternoon' }, { label: 'Evening', value: 'evening' }], draft.peak, (v) => { draft.peak = v; }))),
        [back(), next()]);
    } else if (step === 2) {
      const area = h('textarea', { value: draft.dump, placeholder: 'Finish my degree strongly\nBuild a portfolio\nLearn cybersecurity\nTrain five days a week\nSleep before midnight', style: 'min-height:210px;font-size:16px', 'aria-label': 'Brain dump', oninput: (e) => { draft.dump = e.target.value; } });
      shell('Everything you want over the next 90 days', 'Write it all down, one thing per line. Do not edit yourself yet. Next we turn it into a few clear goals.', h('div.stack', area, h('p.hint', 'Tip: aim for five to eight lines. We will help you pick what matters most.')),
        [back(), h('button.btn.primary.lg', { type: 'button', onclick: () => {
          const lines = draft.dump.split('\n').map((l) => l.trim().replace(/^[-*\d.\s]+/, '')).filter(Boolean).slice(0, 12);
          if (!lines.length) return area.focus();
          const old = new Map(draft.goals.map((g) => [g.title, g]));
          draft.goals = lines.map((t, i) => old.get(t) || { id: uid(), title: t, tier: i < 2 ? 'core' : i < 4 ? 'secondary' : 'support', hours: i < 2 ? 8 : i < 4 ? 4 : 2 });
          step++;
          draw();
        } }, 'Shape my goals', icon('arrow', 18))]);
      setTimeout(() => area.focus(), 50);
    } else {
      const awake = Math.max(0, Math.min(draft.sleep, 1440) - draft.wake);
      const cap = (Math.max(0, awake - 150) * 0.6 * 7) / 60;
      const list = h('div.stack.sm');
      const summary = h('p');
      const paint = () => {
        const total = sum(draft.goals, (g) => g.hours);
        const core = draft.goals.filter((g) => g.tier === 'core').length;
        summary.className = total > cap ? '' : 'muted';
        summary.style.color = total > cap ? 'var(--warn)' : '';
        summary.textContent = `${total}h a week planned, about ${cap.toFixed(0)}h is realistic.${total > cap ? ' That is too much, so trim a goal or lower some hours.' : ''}${core > 3 ? ' More than three core goals splits your focus.' : ''}`;
      };
      const drawList = () => {
        list.replaceChildren(...draft.goals.map((g) => h('div.goal-draft',
          h('input', { type: 'text', value: g.title, 'aria-label': 'Goal', oninput: (e) => { g.title = e.target.value; } }),
          h('select', { 'aria-label': 'Priority', onchange: (e) => { g.tier = e.target.value; g.hours = TIERS[g.tier].hours; drawList(); paint(); } }, Object.entries(TIERS).map(([k, v]) => h('option', { value: k, selected: g.tier === k }, v.label))),
          stepper(g.hours, { min: 0.5, max: 40, step: 0.5, unit: 'h', onChange: (v) => { g.hours = v; paint(); } }),
          h('button.icon-btn', { type: 'button', 'aria-label': 'Remove goal', onclick: () => { draft.goals = draft.goals.filter((x) => x !== g); drawList(); paint(); } }, icon('x', 16)))));
      };
      drawList();
      paint();
      const season = h('input', { type: 'text', value: draft.season, 'aria-label': 'Season name', oninput: (e) => { draft.season = e.target.value; } });
      shell('Choose what deserves your attention', 'Mark one to three goals as core, since they get your best hours. Everything else is secondary or support. Fewer, clearer goals win.',
        h('div.stack', list, summary, h('div.grid2', field('Name this season', season), field('Length', stepper(draft.days, { min: 28, max: 120, step: 7, unit: ' days', onChange: (v) => { draft.days = v; } })))),
        [back(), h('button.btn.primary.lg', { type: 'button', onclick: finish }, icon('sprout', 18), 'Begin my season'), h('button.btn.ghost', { type: 'button', onclick: () => { draft.goals = []; finish(); } }, 'Skip goals for now')]);
    }
  };
  draw();
}
