import { createServices, IN_MEMORY, type TaskBoard } from '@taskboard/core';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { formatWhen, startRemindersRunner, type Notice } from './reminders-runner.js';

let board: TaskBoard;
let clock: Date;
let shown: Notice[];

const at = (iso: string) => new Date(iso);
const iso = (d: Date) => d.toISOString();
const minutes = (n: number) => new Date(clock.getTime() + n * 60_000);

beforeEach(() => {
  board = createServices(IN_MEMORY);
  clock = at('2026-12-01T10:00:00.000Z');
  shown = [];
});

afterEach(() => board.close());

function run(summaryAbove = 3) {
  return startRemindersRunner({ board, show: (n) => shown.push(n), now: () => clock, intervalMs: 3_600_000, summaryAbove });
}

describe('reminders runner', () => {
  it('shows missed reminders on startup, one each when there are 3 or fewer', () => {
    const a = board.tasks.create({ title: 'Call bank', remindAt: iso(minutes(-90)) });
    const b = board.tasks.create({ title: 'Submit form', dueAt: iso(minutes(-30)) });
    const runner = run();
    expect(shown).toEqual([
      { title: 'Reminder', body: 'Call bank', taskId: a.id },
      { title: 'Overdue', body: expect.stringMatching(/^Submit form\nDue /), taskId: b.id },
    ]);
    runner.tick();
    expect(shown).toHaveLength(2); // never twice
    runner.stop();
  });

  it('more than 3 missed on startup → one summary; while running → one each', () => {
    for (let i = 0; i < 4; i++) board.tasks.create({ title: `Missed ${i}`, remindAt: iso(minutes(-10 - i)) });
    const runner = run();
    expect(shown).toEqual([
      { title: 'Missed reminders', body: '4 reminders came due while TaskBoard was closed.', taskId: null },
    ]);

    shown = [];
    for (let i = 0; i < 5; i++) board.tasks.create({ title: `Later ${i}`, remindAt: iso(minutes(1)) });
    clock = minutes(2);
    runner.tick();
    expect(shown.map((n) => n.body)).toEqual(['Later 0', 'Later 1', 'Later 2', 'Later 3', 'Later 4']);
    runner.stop();
  });

  it('a due time reached while running is "Due now"; future ones wait', () => {
    const t = board.tasks.create({ title: 'Meeting', dueAt: iso(minutes(5)) });
    const runner = run();
    expect(shown).toEqual([]);
    clock = minutes(6);
    runner.tick();
    expect(shown).toEqual([{ title: 'Due now', body: expect.stringMatching(/^Meeting\nDue /), taskId: t.id }]);
    runner.stop();
  });

  it('done and archived tasks never notify', () => {
    const done = board.tasks.create({ title: 'Done one', remindAt: iso(minutes(-5)) });
    board.tasks.complete(done.id);
    const archived = board.tasks.create({ title: 'Archived one', dueAt: iso(minutes(-5)) });
    board.tasks.delete(archived.id);
    run().stop();
    expect(shown).toEqual([]);
  });

  it('changing the time re-arms the reminder', () => {
    const t = board.tasks.create({ title: 'Stretch', remindAt: iso(minutes(-1)) });
    const runner = run();
    expect(shown).toHaveLength(1);
    board.tasks.update(t.id, { remindAt: iso(minutes(10)) });
    clock = minutes(11);
    runner.tick();
    expect(shown.map((n) => n.title)).toEqual(['Reminder', 'Reminder']);
    runner.tick();
    expect(shown).toHaveLength(2);
    runner.stop();
  });
});

describe('formatWhen', () => {
  it('uses relative days with local time', () => {
    const now = new Date(2026, 11, 1, 8, 0);
    expect(formatWhen(new Date(2026, 11, 1, 14, 30).toISOString(), now)).toBe('Today 14:30');
    expect(formatWhen(new Date(2026, 11, 2, 9, 0).toISOString(), now)).toBe('Tomorrow 09:00');
    expect(formatWhen(new Date(2026, 10, 30, 9, 0).toISOString(), now)).toBe('Yesterday 09:00');
    expect(formatWhen(new Date(2026, 11, 7, 9, 5).toISOString(), now)).toBe('Mon 7 Dec 09:05');
  });
});
