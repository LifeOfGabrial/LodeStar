// Every change to your data goes through here so the views stay simple.

import { store } from './store.js';
import { addDays, uid, today, tsToYmd } from './util.js';

const find = (arr, id) => arr.find((x) => x.id === id);

export const A = {
  // Tasks
  addTask(t) {
    const task = { id: uid(), title: '', goalId: null, milestoneId: null, due: null, est: null, priority: 0, done: false, doneAt: null, notes: '', createdAt: Date.now(), ...t };
    store.update((s) => s.tasks.unshift(task));
    return task;
  },
  createFromQuick(p) {
    if (!p.title) return null;
    const task = A.addTask({ title: p.title, goalId: p.goalId, due: p.due, est: p.est, priority: p.priority });
    if (p.time !== null && p.due) A.addBlock({ date: p.due, start: p.time, dur: p.est || 45, goalId: p.goalId, taskId: task.id, title: p.title });
    return task;
  },
  updateTask(id, patch) {
    store.update((s) => Object.assign(find(s.tasks, id) || {}, patch));
  },
  toggleTask(id) {
    let nowDone = false;
    store.update((s) => {
      const t = find(s.tasks, id);
      if (!t) return;
      t.done = !t.done;
      t.doneAt = t.done ? Date.now() : null;
      nowDone = t.done;
    });
    return nowDone;
  },
  deleteTask(id) {
    store.update((s) => {
      s.tasks = s.tasks.filter((t) => t.id !== id);
      s.blocks.forEach((b) => {
        if (b.taskId === id) b.taskId = null;
      });
    });
  },

  // Blocks
  addBlock(b) {
    const block = { id: uid(), date: today(), start: 540, dur: 60, goalId: null, taskId: null, title: '', done: false, ...b };
    store.update((s) => s.blocks.push(block));
    return block;
  },
  addBlocks(list) {
    store.update((s) => list.forEach((b) => s.blocks.push({ done: false, taskId: null, ...b, id: uid() })));
  },
  updateBlock(id, patch) {
    store.update((s) => Object.assign(find(s.blocks, id) || {}, patch));
  },
  deleteBlock(id) {
    store.update((s) => {
      s.blocks = s.blocks.filter((b) => b.id !== id);
    });
  },
  toggleBlock(b) {
    store.update((s) => {
      if (b.kind === 'routine') {
        const k = `${b.routineId}:${b.date}`;
        if (s.routineDone[k]) delete s.routineDone[k];
        else s.routineDone[k] = true;
      } else {
        const x = find(s.blocks, b.id);
        if (x) x.done = !x.done;
      }
    });
  },
  skipRoutine(routineId, date) {
    store.update((s) => {
      const r = find(s.routines, routineId);
      if (r) r.skips = [...(r.skips || []), date];
    });
  },

  // Routines
  saveRoutine(r) {
    store.update((s) => {
      const i = s.routines.findIndex((x) => x.id === r.id);
      if (i >= 0) s.routines[i] = { ...s.routines[i], ...r };
      else s.routines.push({ id: uid(), skips: [], ...r });
    });
  },
  deleteRoutine(id) {
    store.update((s) => {
      s.routines = s.routines.filter((r) => r.id !== id);
    });
  },

  // Goals and milestones
  addGoal(g) {
    const goal = { id: uid(), seasonId: null, title: '', why: '', tier: 'secondary', hours: 4, color: 1, milestones: [], createdAt: Date.now(), ...g };
    store.update((s) => {
      goal.seasonId = goal.seasonId || s.activeSeason;
      s.goals.push(goal);
    });
    return goal;
  },
  updateGoal(id, patch, opts) {
    store.update((s) => Object.assign(find(s.goals, id) || {}, patch), opts);
  },
  deleteGoal(id) {
    store.update((s) => {
      s.goals = s.goals.filter((g) => g.id !== id);
      s.tasks.forEach((t) => {
        if (t.goalId === id) {
          t.goalId = null;
          t.milestoneId = null;
        }
      });
      s.blocks.forEach((b) => {
        if (b.goalId === id) b.goalId = null;
      });
      s.routines.forEach((r) => {
        if (r.goalId === id) r.goalId = null;
      });
    });
  },
  addMilestone(goalId, title, due = null) {
    store.update((s) => find(s.goals, goalId)?.milestones.push({ id: uid(), title, due, done: false, doneAt: null }));
  },
  toggleMilestone(goalId, mid) {
    let nowDone = false;
    store.update((s) => {
      const m = find(find(s.goals, goalId)?.milestones || [], mid);
      if (!m) return;
      m.done = !m.done;
      m.doneAt = m.done ? Date.now() : null;
      nowDone = m.done;
    });
    return nowDone;
  },
  updateMilestone(goalId, mid, patch, opts) {
    store.update((s) => Object.assign(find(find(s.goals, goalId)?.milestones || [], mid) || {}, patch), opts);
  },
  deleteMilestone(goalId, mid) {
    store.update((s) => {
      const g = find(s.goals, goalId);
      if (g) g.milestones = g.milestones.filter((m) => m.id !== mid);
      s.tasks.forEach((t) => {
        if (t.milestoneId === mid) t.milestoneId = null;
      });
    });
  },

  // Seasons
  createSeason({ name, start = today(), days = 90, intention = '', carry = [] }) {
    const id = uid();
    store.update((s) => {
      s.seasons.push({ id, name, start, end: addDays(start, days - 1), intention, createdAt: Date.now() });
      s.activeSeason = id;
      for (const gid of carry) {
        const g = find(s.goals, gid);
        if (!g) continue;
        s.goals.push({ ...g, id: uid(), seasonId: id, milestones: g.milestones.filter((m) => !m.done).map((m) => ({ ...m, id: uid() })) });
      }
    });
    return id;
  },
  updateSeason(id, patch, opts) {
    store.update((s) => Object.assign(find(s.seasons, id) || {}, patch), opts);
  },

  // Daily ritual
  setRitual(date, patch, opts) {
    store.update((s) => {
      s.ritual[date] = { ...(s.ritual[date] || {}), ...patch };
    }, opts);
  },

  // Brain dump
  dump(text) {
    store.update((s) => s.braindump.unshift({ id: uid(), text, ts: Date.now() }));
  },
  removeDump(id) {
    store.update((s) => {
      s.braindump = s.braindump.filter((d) => d.id !== id);
    });
  },

  // Focus session records
  recordSession(x) {
    const rec = { id: uid(), energy: null, note: '', ...x };
    store.update((s) => s.sessions.push(rec));
    return rec;
  },
  updateSession(id, patch) {
    store.update((s) => Object.assign(find(s.sessions, id) || {}, patch));
  },
};

export const dayOf = tsToYmd;
