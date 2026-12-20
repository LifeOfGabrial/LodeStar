// Sample data so you can see every screen filled in. It replaces whatever is saved.

import { defaultState } from './store.js';
import { addDays, diffDays, today, uid, weekStartOf, ymd } from './util.js';

export function demoState() {
  const s = defaultState();
  const t = today();
  s.onboarded = true;
  s.settings.name = '';
  s.settings.peak = 'morning';
  const sid = uid();
  s.seasons.push({ id: sid, name: 'Honours prep', start: addDays(t, -34), end: addDays(t, 55), intention: 'Finish the degree strongly, build a cybersecurity portfolio and get stronger in the gym.', createdAt: Date.now() });
  s.activeSeason = sid;
  const mk = (title, why, tier, hours, color, ms) => ({ id: uid(), seasonId: sid, title, why, tier, hours, color, milestones: ms.map(([mt, off, done]) => ({ id: uid(), title: mt, due: addDays(t, off), done: !!done, doneAt: done ? Date.now() - 864e5 * 3 : null })), createdAt: Date.now() });
  const gProg = mk('Programming', 'Become a confident full stack developer', 'core', 8, 1, [['Finish the Python fundamentals course', -10, 1], ['Build and ship two practical projects', 25], ['Publish both on GitHub with READMEs', 45]]);
  const gCyber = mk('Cybersecurity', 'Build a portfolio that opens doors', 'core', 6, 5, [['Complete 20 hands-on labs', 30], ['Write up three lab reports', 50]]);
  const gEdu = mk('Honours application', 'Keep the marks and the paperwork strong', 'secondary', 4, 2, [['Gather transcripts and references', 12], ['Submit the application', 40]]);
  const gFit = mk('Fitness', 'Train consistently, five days a week', 'secondary', 5, 3, [['Hit a bodyweight bench press', 35]]);
  const gLife = mk('Sleep and reading', 'Protect the basics', 'support', 3, 6, []);
  s.goals.push(gProg, gCyber, gEdu, gFit, gLife);

  const task = (title, g, due, est, done, pr = 0) => s.tasks.push({ id: uid(), title, goalId: g && g.id, milestoneId: null, due: due === null ? null : addDays(t, due), est, priority: pr, done: !!done, doneAt: done ? Date.now() - 864e5 * (done === true ? 1 : done) : null, notes: '', createdAt: Date.now() - Math.random() * 864e6 });
  task('Build the task list component', gProg, 0, 90, false, 2);
  task('Review pull request notes', gProg, 1, 30, false);
  task('Write unit tests for the planner', gProg, 3, 60, false);
  task('Finish the buffer overflow lab', gCyber, 0, 60, false, 2);
  task('Read the OWASP top ten summary', gCyber, 2, 45, false);
  task('Request transcript from the registrar', gEdu, -1, 15, false, 1);
  task('Email lecturer for a reference letter', gEdu, 2, 20, false);
  task('Plan next week’s training split', gFit, 1, 20, false);
  task('Order protein and creatine', null, 4, null, false);
  task('Set up Python virtual environments', gProg, -3, 30, 3);
  task('Finish the SQL injection lab', gCyber, -2, 60, 2);
  task('Upload week one notes', gEdu, -1, 15, true);

  const sessions = [];
  // Each goal gets a pace against its weekly target, so the sample shows a mix of statuses.
  const plan = [
    { g: gProg, pace: 0.98, hours: [8, 11], q: 0, spread: [1, 2, 3, 4, 5] },
    { g: gCyber, pace: 0.62, hours: [14, 17], q: 0, spread: [1, 2, 3, 4, 6] },
    { g: gEdu, pace: 0.4, hours: [19, 20], q: -8, spread: [2, 4] },
    { g: gFit, pace: 0.92, hours: [17, 18], q: 6, spread: [1, 2, 4, 5, 6] },
    { g: gLife, pace: 0.85, hours: [21, 21], q: -4, spread: [0, 1, 2, 3, 4, 5, 6] },
  ];
  for (let d = 33; d >= 0; d--) {
    const date = addDays(t, -d);
    const wd = new Date(date + 'T12:00').getDay();
    if (Math.random() < 0.1) continue;
    for (const p of plan) {
      if (!p.spread.includes(wd)) continue;
      let minutes = (p.g.hours * 60 * p.pace) / p.spread.length * (0.7 + Math.random() * 0.6);
      let hour = p.hours[0] + (p.hours[1] > p.hours[0] ? Math.floor(Math.random() * (p.hours[1] - p.hours[0] + 1)) : 0);
      let offset = Math.floor(Math.random() * 25);
      while (minutes >= 20) {
        const planned = Math.min(Math.round(minutes / 5) * 5, [25, 45, 50, 60][Math.floor(Math.random() * 4)]);
        const actual = Math.max(15, Math.round(planned * (0.75 + Math.random() * 0.25)));
        const start = new Date(date + 'T00:00').getTime() + (hour * 60 + offset) * 60000;
        const dist = Math.floor(Math.random() * (hour >= 19 ? 5 : 3));
        const quality = Math.max(20, Math.min(98, Math.round(92 - dist * 7 + p.q - (hour >= 19 ? 8 : 0) - Math.random() * 10 + (hour <= 10 ? 5 : 0))));
        const energy = Math.max(1, Math.min(5, Math.round((p.g === gFit ? 4.4 : p.g === gEdu ? 2.4 : p.g === gCyber ? 3.6 : 3.2) + (Math.random() - 0.5) * 1.6)));
        sessions.push({ id: uid(), start, end: start + actual * 60000, plannedMin: planned, actualMin: actual, goalId: p.g.id, taskId: null, blockId: null, distractions: dist, tabAways: 0, pauses: 0, quality, completed: true, energy, note: '' });
        minutes -= planned;
        offset += actual + 12;
        if (offset > 55) { hour += 1; offset = offset - 60 + Math.floor(Math.random() * 10); }
      }
    }
  }
  s.sessions = sessions;

  s.routines.push(
    { id: uid(), title: 'Gym', goalId: gFit.id, days: [1, 2, 4, 5, 6], start: 17 * 60, dur: 75, skips: [], from: addDays(t, -34) },
    { id: uid(), title: 'Reading before bed', goalId: gLife.id, days: [0, 1, 2, 3, 4, 5, 6], start: 21 * 60 + 30, dur: 30, skips: [], from: addDays(t, -34) });

  const ws = weekStartOf(t);
  const block = (off, start, dur, g, title) => s.blocks.push({ id: uid(), date: addDays(ws, off), start, dur, goalId: g.id, taskId: null, title, done: addDays(ws, off) < t && Math.random() < 0.75 });
  block(0, 8 * 60, 120, gProg, 'Build the task list component');
  block(0, 11 * 60, 60, gCyber, 'Finish the buffer overflow lab');
  block(1, 8 * 60 + 30, 90, gProg, 'Planner tests');
  block(1, 14 * 60, 60, gEdu, 'Honours paperwork');
  block(2, 8 * 60, 120, gCyber, 'Lab session');
  block(2, 13 * 60, 90, gProg, 'Deep work');
  block(3, 9 * 60, 90, gProg, 'Portfolio site');
  block(4, 8 * 60, 90, gCyber, 'Write up lab report');
  block(5, 10 * 60, 120, gProg, 'Project build');
  s.external.push(
    { id: uid(), date: addDays(ws, 0), start: 13 * 60, dur: 90, title: 'Lecture: Software Architecture', src: 'manual' },
    { id: uid(), date: addDays(ws, 1), start: 10 * 60, dur: 120, title: 'Practical class', src: 'manual' },
    { id: uid(), date: addDays(ws, 2), start: 15 * 60, dur: 60, title: 'Group meeting', src: 'manual' },
    { id: uid(), date: addDays(ws, 3), start: 11 * 60 + 30, dur: 90, title: 'Lecture: Databases', src: 'manual' });

  s.routines.forEach((r) => { for (let i = 1; i <= 30; i++) { const date = addDays(t, -i); if (r.days.includes(new Date(date + 'T12:00').getDay()) && Math.random() < 0.8) s.routineDone[`${r.id}:${date}`] = true; } });
  s.ritual[addDays(t, -1)] = { evening: true, rating: 4, well: 'Two deep sessions before lunch.', blocker: 'Phone at night.', priorities: ['', '', ''] };
  s.journal.push({ id: uid(), ts: Date.now() - 864e5, text: 'Went well: Two deep sessions before lunch.\nIn the way: Phone at night.', mood: 4, kind: 'evening' });
  s.memory.push({ id: uid(), text: 'I focus best before 11am. Exams begin in mid January.', ts: Date.now() });
  s.braindump.push({ id: uid(), text: 'Look into a bug bounty program', ts: Date.now() }, { id: uid(), text: 'Learn Docker basics', ts: Date.now() });
  return s;
}
