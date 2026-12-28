import { beforeEach, describe, expect, it } from 'vitest';
import { computeDueReminders } from '../domains/reminders/model.js';
import type { Task } from '../domains/tasks/model.js';
import type { Services } from '../services.js';

export interface FakeClock {
  now: () => Date;
  set(iso: string): void;
}

/** A clock that advances 1 second on every read, so timestamps are distinct and ordered. */
export function fakeClock(startIso = '2026-01-01T09:00:00.000Z'): FakeClock {
  let t = new Date(startIso).getTime();
  return {
    now: () => {
      const d = new Date(t);
      t += 1000;
      return d;
    },
    set: (iso) => {
      t = new Date(iso).getTime();
    },
  };
}

/**
 * The same behaviour suite runs against every repository implementation
 * (in-memory and SQLite), so they are proven to behave the same.
 */
export function serviceSuite(label: string, make: (now: () => Date) => Services): void {
  describe(`services (${label})`, () => {
    let s: Services;
    let clock: FakeClock;

    beforeEach(() => {
      clock = fakeClock();
      s = make(clock.now);
    });

    const titles = (tasks: Task[]) => tasks.map((t) => t.title);

    describe('categories', () => {
      it('seeds Tasks (default), Study, Work, Personal with their colors', () => {
        const list = s.categories.list();
        expect(list.map((c) => [c.name, c.color, c.abbreviation, c.isDefault])).toEqual([
          ['Tasks', '#64748B', 'tsk', true],
          ['Personal', '#22C55E', 'prs', false],
          ['Study', '#3B82F6', 'sdy', false],
          ['Work', '#F59E0B', 'wrk', false],
        ]);
        expect(s.categories.getDefault().name).toBe('Tasks');
      });

      it('defaults the abbreviation to the first 3 letters, lowercased', () => {
        expect(s.categories.create({ name: 'Gym', color: '#123456' }).abbreviation).toBe('gym');
        expect(s.categories.create({ name: ' My Work ', color: '#123456' }).abbreviation).toBe('myw');
        expect(s.categories.create({ name: 'Ab', color: '#123456' }).abbreviation).toBe('ab');
      });

      it('accepts, validates and edits abbreviations (1–4 chars, lowercase, not unique)', () => {
        const c = s.categories.create({ name: 'Health', color: '#123456', abbreviation: ' HLTH ' });
        expect(c.abbreviation).toBe('hlth');
        expect(s.categories.update(c.id, { abbreviation: 'sdy' }).abbreviation).toBe('sdy');
        expect(s.categories.get(c.id)!.abbreviation).toBe('sdy');
        expect(() => s.categories.update(c.id, { abbreviation: '' })).toThrow(/Abbreviation/);
        expect(() => s.categories.update(c.id, { abbreviation: 'toolong' })).toThrow(/Abbreviation/);
        expect(() => s.categories.update(c.id, { abbreviation: 'a b' })).toThrow(/Abbreviation/);
      });

      it('creates, renames and recolors', () => {
        const c = s.categories.create({ name: ' Health ', color: '#ff0000' });
        expect(c).toMatchObject({ name: 'Health', color: '#FF0000', isDefault: false });
        const u = s.categories.update(c.id, { name: 'Fitness', color: '#00ff00' });
        expect(s.categories.get(c.id)).toEqual(u);
        expect(u).toMatchObject({ name: 'Fitness', color: '#00FF00' });
      });

      it('rejects duplicate names case-insensitively', () => {
        expect(() => s.categories.create({ name: 'study', color: '#123456' })).toThrow(/already exists/);
        const work = s.categories.findByName('WORK')!;
        expect(() => s.categories.update(work.id, { name: 'PERSONAL' })).toThrow(/already exists/);
        expect(s.categories.update(work.id, { name: 'WORK' }).name).toBe('WORK');
      });

      it('rejects bad names and colors', () => {
        expect(() => s.categories.create({ name: '  ', color: '#123456' })).toThrow(/name is required/);
        expect(() => s.categories.create({ name: 'X', color: 'red' })).toThrow(/hex color/);
      });

      it('the default category can be renamed and recolored but not deleted', () => {
        const def = s.categories.getDefault();
        s.categories.update(def.id, { name: 'Inbox', color: '#000000' });
        expect(s.categories.getDefault()).toMatchObject({ id: def.id, name: 'Inbox', isDefault: true });
        expect(() => s.categories.delete(def.id)).toThrow(/cannot be deleted/);
      });

      it('deleting a category moves its tasks (including archived) to the default', () => {
        const study = s.categories.findByName('Study')!;
        const a = s.tasks.create({ title: 'a', categoryId: study.id });
        const b = s.tasks.create({ title: 'b', categoryId: study.id });
        s.tasks.delete(b.id);
        s.categories.delete(study.id);
        const def = s.categories.getDefault();
        expect(s.categories.get(study.id)).toBeNull();
        expect(s.tasks.get(a.id)!.categoryId).toBe(def.id);
        expect(s.tasks.get(b.id)!.categoryId).toBe(def.id);
      });

      it('deleting a missing category fails', () => {
        expect(() => s.categories.delete('nope')).toThrow(/not found/);
      });
    });

    describe('tasks', () => {
      it('creates with defaults: todo, med, default category, bottom of column', () => {
        const a = s.tasks.create({ title: '  First  ' });
        const b = s.tasks.create({ title: 'Second' });
        expect(a).toMatchObject({
          title: 'First',
          status: 'todo',
          priority: 'med',
          categoryId: s.categories.getDefault().id,
          description: null,
          completedAt: null,
          archivedAt: null,
        });
        expect(b.position).toBeGreaterThan(a.position);
        expect(titles(s.tasks.list({ status: 'todo' }))).toEqual(['First', 'Second']);
        expect(s.tasks.get(a.id)).toEqual(a);
      });

      it('validates title, priority, category and dates', () => {
        expect(() => s.tasks.create({ title: ' ' })).toThrow(/title is required/);
        expect(() => s.tasks.create({ title: 'x', priority: 'urgent' as never })).toThrow(/priority/);
        expect(() => s.tasks.create({ title: 'x', categoryId: 'missing' })).toThrow(/not found/);
        expect(() => s.tasks.create({ title: 'x', dueAt: 'tomorrow' })).toThrow(/ISO datetime/);
      });

      it('normalizes dates to UTC ISO', () => {
        const t = s.tasks.create({ title: 'x', dueAt: '2026-03-01T10:00:00+02:00' });
        expect(t.dueAt).toBe('2026-03-01T08:00:00.000Z');
      });

      it('updates editable fields and clears nullable ones', () => {
        const work = s.categories.findByName('Work')!;
        const t = s.tasks.create({ title: 'x', dueAt: '2026-03-01T00:00:00Z', description: 'd' });
        const u = s.tasks.update(t.id, { title: 'y', priority: 'high', categoryId: work.id, dueAt: null, description: null });
        expect(u).toMatchObject({ title: 'y', priority: 'high', categoryId: work.id, dueAt: null, description: null });
        expect(u.updatedAt > t.updatedAt).toBe(true);
        expect(s.tasks.get(t.id)).toEqual(u);
        expect(() => s.tasks.update('missing', { title: 'z' })).toThrow(/not found/);
      });

      it('move to done sets completedAt; moving out clears it', () => {
        const t = s.tasks.create({ title: 'x' });
        const done = s.tasks.move(t.id, 'done');
        expect(done.completedAt).not.toBeNull();
        const back = s.tasks.move(t.id, 'todo');
        expect(back.completedAt).toBeNull();
      });

      it('move places at an index and renumbers the column', () => {
        const [a, b, c] = ['a', 'b', 'c'].map((title) => s.tasks.create({ title }));
        s.tasks.move(c!.id, 'todo', 0);
        expect(titles(s.tasks.list({ status: 'todo' }))).toEqual(['c', 'a', 'b']);
        s.tasks.move(c!.id, 'todo', 99);
        expect(titles(s.tasks.list({ status: 'todo' }))).toEqual(['a', 'b', 'c']);
        s.tasks.move(a!.id, 'doing');
        s.tasks.move(b!.id, 'doing', 0);
        expect(titles(s.tasks.list({ status: 'doing' }))).toEqual(['b', 'a']);
        expect(s.tasks.list({ status: 'doing' }).map((t) => t.position)).toEqual([0, 1]);
        expect(() => s.tasks.move(a!.id, 'later' as never)).toThrow(/Invalid status/);
        expect(() => s.tasks.move(a!.id, 'todo', -1)).toThrow(/position/);
      });

      it('setColumnOrder saves an order; unlisted tasks follow in their old order', () => {
        const [a, , c, d] = ['a', 'b', 'c', 'd'].map((title) => s.tasks.create({ title }));
        const doing = s.tasks.create({ title: 'doing' });
        s.tasks.move(doing.id, 'doing');
        const other = s.tasks.create({ title: 'other' });
        s.tasks.move(other.id, 'doing', 0);
        s.tasks.setColumnOrder({ todo: [c!.id, a!.id, doing.id, 'missing'], doing: [doing.id] });
        expect(titles(s.tasks.list({ status: 'todo' }))).toEqual(['c', 'a', 'b', 'd']);
        expect(s.tasks.list({ status: 'todo' }).map((t) => t.position)).toEqual([0, 1, 2, 3]);
        expect(s.tasks.get(d!.id)!.updatedAt).toBe(d!.updatedAt);
        expect(titles(s.tasks.list({ status: 'doing' }))).toEqual(['doing', 'other']);
        expect(() => s.tasks.setColumnOrder({ later: [] } as never)).toThrow(/Invalid status/);
      });

      it('list orders by status then position', () => {
        const a = s.tasks.create({ title: 'a' });
        s.tasks.create({ title: 'b' });
        const c = s.tasks.create({ title: 'c' });
        s.tasks.move(c.id, 'doing');
        s.tasks.complete(a.id);
        expect(titles(s.tasks.list())).toEqual(['b', 'c', 'a']);
      });

      it('complete and uncomplete (uncomplete goes to doing)', () => {
        const t = s.tasks.create({ title: 'x' });
        const done = s.tasks.complete(t.id);
        expect(done.status).toBe('done');
        expect(s.tasks.complete(t.id)).toEqual(done);
        const undone = s.tasks.uncomplete(t.id);
        expect(undone).toMatchObject({ status: 'doing', completedAt: null });
        expect(s.tasks.uncomplete(t.id)).toEqual(undone);
      });

      it('filters by status, category, dueBefore and search', () => {
        const study = s.categories.findByName('Study')!;
        s.tasks.create({ title: 'Read chapter', categoryId: study.id, dueAt: '2026-02-01T00:00:00Z' });
        s.tasks.create({ title: 'Buy milk', description: 'and BREAD', dueAt: '2026-04-01T00:00:00Z' });
        s.tasks.create({ title: 'No date' });
        expect(titles(s.tasks.list({ categoryId: study.id }))).toEqual(['Read chapter']);
        expect(titles(s.tasks.list({ dueBefore: '2026-03-01T00:00:00Z' }))).toEqual(['Read chapter']);
        expect(titles(s.tasks.list({ search: 'bread' }))).toEqual(['Buy milk']);
        expect(titles(s.tasks.list({ search: 'CHAPTER' }))).toEqual(['Read chapter']);
        expect(s.tasks.list({ status: 'done' })).toEqual([]);
      });

      it('delete archives; restore brings it back to the bottom; purge removes it and its notes', () => {
        const a = s.tasks.create({ title: 'a' });
        s.tasks.create({ title: 'b' });
        s.notes.add(a.id, 'hello', 'me');
        s.tasks.delete(a.id);
        expect(titles(s.tasks.list())).toEqual(['b']);
        expect(titles(s.tasks.list({ includeArchived: true }))).toContain('a');
        expect(s.tasks.get(a.id)!.archivedAt).not.toBeNull();
        expect(s.notes.listForTask(a.id)).toHaveLength(1);

        s.tasks.restore(a.id);
        expect(titles(s.tasks.list())).toEqual(['b', 'a']);

        s.tasks.purge(a.id);
        expect(s.tasks.get(a.id)).toBeNull();
        expect(s.notes.listForTask(a.id)).toEqual([]);
        expect(() => s.tasks.purge(a.id)).toThrow(/not found/);
      });
    });

    describe('notes', () => {
      it('adds (oldest first), edits and deletes', () => {
        const t = s.tasks.create({ title: 'x' });
        const n1 = s.notes.add(t.id, 'first', 'me');
        const n2 = s.notes.add(t.id, 'second', 'claude');
        expect(s.notes.listForTask(t.id).map((n) => n.body)).toEqual(['first', 'second']);
        expect(n2.author).toBe('claude');
        expect(n1.updatedAt).toBeNull();

        const edited = s.notes.update(n1.id, 'first (edited)');
        expect(edited.updatedAt).not.toBeNull();
        expect(s.notes.listForTask(t.id)[0]).toEqual(edited);

        s.notes.delete(n2.id);
        expect(s.notes.listForTask(t.id).map((n) => n.id)).toEqual([n1.id]);
      });

      it('fails clearly for missing task, missing note, empty body, bad author', () => {
        const t = s.tasks.create({ title: 'x' });
        expect(() => s.notes.add('missing', 'hi', 'me')).toThrow(/Task not found: missing/);
        expect(() => s.notes.add(t.id, '  ', 'me')).toThrow(/body is required/);
        expect(() => s.notes.add(t.id, 'hi', 'bot' as never)).toThrow(/author/);
        const n = s.notes.add(t.id, 'hi', 'me');
        expect(() => s.notes.update(n.id, '')).toThrow(/body is required/);
        expect(() => s.notes.update('missing', 'x')).toThrow(/not found/);
        expect(() => s.notes.delete('missing')).toThrow(/not found/);
      });
    });

    describe('subtasks', () => {
      it('adds at the bottom, edits title and note, reorders and deletes', () => {
        const t = s.tasks.create({ title: 'x' });
        const a = s.subtasks.add(t.id, ' a ');
        const b = s.subtasks.add(t.id, 'b');
        const c = s.subtasks.add(t.id, 'c');
        expect(a).toMatchObject({ title: 'a', note: null, done: false, position: 0 });
        expect(s.subtasks.listForTask(t.id).map((x) => x.title)).toEqual(['a', 'b', 'c']);

        expect(s.subtasks.update(b.id, { title: 'B', note: 'remember' })).toMatchObject({ title: 'B', note: 'remember' });
        expect(s.subtasks.update(b.id, { note: '  ' }).note).toBeNull();

        s.subtasks.move(c.id, 0);
        expect(s.subtasks.listForTask(t.id).map((x) => [x.title, x.position])).toEqual([
          ['c', 0],
          ['a', 1],
          ['B', 2],
        ]);
        s.subtasks.delete(a.id);
        expect(s.subtasks.listForTask(t.id).map((x) => [x.title, x.position])).toEqual([
          ['c', 0],
          ['B', 1],
        ]);
      });

      it('counts done / total per task', () => {
        const t = s.tasks.create({ title: 'x' });
        const u = s.tasks.create({ title: 'y' });
        const a = s.subtasks.add(t.id, 'a');
        s.subtasks.add(t.id, 'b');
        s.subtasks.setDone(a.id, true);
        expect(s.subtasks.countsByTask()).toEqual({ [t.id]: { done: 1, total: 2 } });
        expect(s.subtasks.countsByTask()[u.id]).toBeUndefined();
      });

      it('ticking the last open subtask completes the task; unticking moves it back to doing', () => {
        const t = s.tasks.create({ title: 'x' });
        const a = s.subtasks.add(t.id, 'a');
        const b = s.subtasks.add(t.id, 'b');
        s.subtasks.setDone(a.id, true);
        expect(s.tasks.get(t.id)!.status).toBe('todo');
        s.subtasks.setDone(b.id, true);
        expect(s.tasks.get(t.id)!.status).toBe('done');
        expect(s.tasks.get(t.id)!.completedAt).not.toBeNull();

        s.subtasks.setDone(a.id, false);
        expect(s.tasks.get(t.id)).toMatchObject({ status: 'doing', completedAt: null });
      });

      it('unticking on a task that is not done leaves its status alone', () => {
        const t = s.tasks.create({ title: 'x' });
        const a = s.subtasks.add(t.id, 'a');
        s.subtasks.add(t.id, 'b');
        s.subtasks.setDone(a.id, true);
        s.subtasks.setDone(a.id, false);
        expect(s.tasks.get(t.id)!.status).toBe('todo');
      });

      it('purging a task removes its subtasks', () => {
        const t = s.tasks.create({ title: 'x' });
        s.subtasks.add(t.id, 'a');
        s.tasks.purge(t.id);
        expect(s.subtasks.listForTask(t.id)).toEqual([]);
        expect(s.subtasks.countsByTask()).toEqual({});
      });

      it('fails clearly for missing task or subtask, empty title, bad position', () => {
        const t = s.tasks.create({ title: 'x' });
        expect(() => s.subtasks.add('missing', 'a')).toThrow(/Task not found: missing/);
        expect(() => s.subtasks.add(t.id, '  ')).toThrow(/title is required/);
        const a = s.subtasks.add(t.id, 'a');
        expect(() => s.subtasks.update(a.id, { title: '' })).toThrow(/title is required/);
        expect(() => s.subtasks.move(a.id, -1)).toThrow(/position/);
        expect(() => s.subtasks.setDone('missing', true)).toThrow(/not found/);
        expect(() => s.subtasks.delete('missing')).toThrow(/not found/);
      });
    });

    describe('milestones', () => {
      it('creates (default category), lists by date, edits and deletes', () => {
        const later = s.milestones.create({ title: 'v1.0', date: '2026-03-01T12:00:00Z' });
        const study = s.categories.findByName('Study')!;
        const sooner = s.milestones.create({
          title: ' Exam week ',
          date: '2026-02-01T12:00:00Z',
          categoryId: study.id,
          description: 'all exams',
        });
        expect(later.categoryId).toBe(s.categories.getDefault().id);
        expect(sooner).toMatchObject({ title: 'Exam week', description: 'all exams', categoryId: study.id });
        expect(s.milestones.list().map((m) => m.title)).toEqual(['Exam week', 'v1.0']);

        const edited = s.milestones.update(later.id, { title: 'v1', description: '  ', date: '2026-01-15T12:00:00Z' });
        expect(edited).toMatchObject({ title: 'v1', description: null, date: '2026-01-15T12:00:00.000Z' });
        expect(s.milestones.list().map((m) => m.title)).toEqual(['v1', 'Exam week']);

        s.milestones.delete(later.id);
        expect(s.milestones.get(later.id)).toBeNull();
        expect(() => s.milestones.delete(later.id)).toThrow(/not found/);
      });

      it('validates title, date and category', () => {
        expect(() => s.milestones.create({ title: ' ', date: '2026-01-01T00:00:00Z' })).toThrow(/title is required/);
        expect(() => s.milestones.create({ title: 'x', date: 'soon' })).toThrow(/ISO datetime/);
        expect(() => s.milestones.create({ title: 'x', date: '2026-01-01T00:00:00Z', categoryId: 'nope' })).toThrow(
          /Category not found/,
        );
      });

      it('links a task (one milestone per task), unlinks with null, rejects unknown milestones', () => {
        const m = s.milestones.create({ title: 'M', date: '2026-02-01T00:00:00Z' });
        const t = s.tasks.create({ title: 'x', milestoneId: m.id });
        expect(t.milestoneId).toBe(m.id);
        expect(s.tasks.list({ milestoneId: m.id }).map((x) => x.id)).toEqual([t.id]);
        expect(s.tasks.update(t.id, { milestoneId: null }).milestoneId).toBeNull();
        expect(() => s.tasks.update(t.id, { milestoneId: 'nope' })).toThrow(/Milestone not found/);
        expect(s.tasks.create({ title: 'y' }).milestoneId).toBeNull();
      });

      it('deleting a milestone unlinks its tasks, which stay', () => {
        const m = s.milestones.create({ title: 'M', date: '2026-02-01T00:00:00Z' });
        const t = s.tasks.create({ title: 'x', milestoneId: m.id });
        s.milestones.delete(m.id);
        expect(s.tasks.get(t.id)).toMatchObject({ title: 'x', milestoneId: null });
      });

      it('deleting a category moves its milestones to the default category', () => {
        const study = s.categories.findByName('Study')!;
        const m = s.milestones.create({ title: 'M', date: '2026-02-01T00:00:00Z', categoryId: study.id });
        s.categories.delete(study.id);
        expect(s.milestones.get(m.id)!.categoryId).toBe(s.categories.getDefault().id);
      });

      it('the milestone follows a linked task whose due date passes it (create, update, link)', () => {
        const m = s.milestones.create({ title: 'M', date: '2026-02-10T00:00:00Z' });
        s.tasks.create({ title: 'before', dueAt: '2026-02-05T00:00:00Z', milestoneId: m.id });
        expect(s.milestones.get(m.id)!.date).toBe('2026-02-10T00:00:00.000Z');

        const t = s.tasks.create({ title: 'after', dueAt: '2026-02-12T00:00:00Z', milestoneId: m.id });
        expect(s.milestones.get(m.id)!.date).toBe('2026-02-12T00:00:00.000Z');

        s.tasks.update(t.id, { dueAt: '2026-02-20T00:00:00Z' });
        expect(s.milestones.get(m.id)!.date).toBe('2026-02-20T00:00:00.000Z');

        // Moving the task earlier, or the milestone itself, never drags the other along.
        s.tasks.update(t.id, { dueAt: '2026-02-01T00:00:00Z' });
        expect(s.milestones.get(m.id)!.date).toBe('2026-02-20T00:00:00.000Z');
        s.milestones.update(m.id, { date: '2026-01-01T00:00:00Z' });
        expect(s.tasks.get(t.id)!.dueAt).toBe('2026-02-01T00:00:00.000Z');

        const other = s.milestones.create({ title: 'N', date: '2026-01-01T00:00:00Z' });
        const late = s.tasks.create({ title: 'late', dueAt: '2026-03-01T00:00:00Z' });
        s.tasks.update(late.id, { milestoneId: other.id });
        expect(s.milestones.get(other.id)!.date).toBe('2026-03-01T00:00:00.000Z');
      });
    });

    describe('bulk task actions', () => {
      it('updateMany, completeMany, deleteMany and restoreMany act on every id, all or nothing', () => {
        const a = s.tasks.create({ title: 'a' });
        const b = s.tasks.create({ title: 'b' });
        const work = s.categories.findByName('Work')!;
        s.tasks.updateMany([a.id, b.id], { priority: 'high', categoryId: work.id });
        expect(s.tasks.list().map((t) => [t.priority, t.categoryId])).toEqual([
          ['high', work.id],
          ['high', work.id],
        ]);

        expect(() => s.tasks.updateMany([a.id, 'missing'], { priority: 'low' })).toThrow(/not found/);
        expect(s.tasks.get(a.id)!.priority).toBe('high');
        expect(() => s.tasks.updateMany([], { priority: 'low' })).toThrow(/not be empty/);

        s.tasks.completeMany([a.id, b.id]);
        expect(s.tasks.list().map((t) => t.status)).toEqual(['done', 'done']);

        s.tasks.deleteMany([a.id, b.id]);
        expect(s.tasks.list()).toEqual([]);
        s.tasks.restoreMany([a.id, b.id]);
        expect(s.tasks.list()).toHaveLength(2);
      });

      it('shiftDates moves due dates and milestone dates by whole days; undated tasks stay', () => {
        const m = s.milestones.create({ title: 'M', date: '2026-02-10T12:00:00Z' });
        const a = s.tasks.create({ title: 'a', dueAt: '2026-02-01T12:00:00Z' });
        const undated = s.tasks.create({ title: 'u' });
        const result = s.tasks.shiftDates({ taskIds: [a.id, undated.id], milestoneIds: [m.id] }, 3);
        expect(result.tasks.map((t) => t.dueAt)).toEqual(['2026-02-04T12:00:00.000Z', null]);
        expect(result.milestones.map((x) => x.date)).toEqual(['2026-02-13T12:00:00.000Z']);
        s.tasks.shiftDates({ taskIds: [a.id] }, -4);
        expect(s.tasks.get(a.id)!.dueAt).toBe('2026-01-31T12:00:00.000Z');
        expect(() => s.tasks.shiftDates({ taskIds: [a.id] }, 1.5)).toThrow(/integer/);
        expect(() => s.tasks.shiftDates({ milestoneIds: ['nope'] }, 1)).toThrow(/Milestone not found/);
      });

      it('shiftDates: a task dragged past its milestone pulls the milestone along', () => {
        const m = s.milestones.create({ title: 'M', date: '2026-02-10T00:00:00Z' });
        const t = s.tasks.create({ title: 't', dueAt: '2026-02-08T00:00:00Z', milestoneId: m.id });
        s.tasks.shiftDates({ taskIds: [t.id] }, 5);
        expect(s.milestones.get(m.id)!.date).toBe('2026-02-13T00:00:00.000Z');
      });
    });

    describe('reminders', () => {
      it('fires remind and due once each, oldest first, including missed ones', () => {
        const t = s.tasks.create({
          title: 'x',
          remindAt: '2026-01-02T08:00:00Z',
          dueAt: '2026-01-02T10:00:00Z',
        });
        expect(s.reminders.dueReminders(new Date('2026-01-02T07:59:59Z'))).toEqual([]);
        const later = new Date('2026-01-03T00:00:00Z');
        expect(s.reminders.dueReminders(later)).toEqual([
          { taskId: t.id, kind: 'remind', at: '2026-01-02T08:00:00.000Z' },
          { taskId: t.id, kind: 'due', at: '2026-01-02T10:00:00.000Z' },
        ]);
        s.reminders.markSent(t.id, 'remind');
        s.reminders.markSent(t.id, 'due');
        expect(s.reminders.dueReminders(later)).toEqual([]);
      });

      it('re-arms when the time changes', () => {
        const t = s.tasks.create({ title: 'x', remindAt: '2026-01-02T08:00:00Z' });
        s.reminders.markSent(t.id, 'remind');
        s.tasks.update(t.id, { remindAt: '2026-01-02T09:00:00Z' });
        expect(s.reminders.dueReminders(new Date('2026-01-03T00:00:00Z'))).toEqual([
          { taskId: t.id, kind: 'remind', at: '2026-01-02T09:00:00.000Z' },
        ]);
      });

      it('done and archived tasks never notify', () => {
        const a = s.tasks.create({ title: 'a', remindAt: '2026-01-02T08:00:00Z' });
        const b = s.tasks.create({ title: 'b', dueAt: '2026-01-02T08:00:00Z' });
        s.tasks.complete(a.id);
        s.tasks.delete(b.id);
        expect(s.reminders.dueReminders(new Date('2026-01-03T00:00:00Z'))).toEqual([]);
      });

      it('markSent validates', () => {
        const t = s.tasks.create({ title: 'x' });
        expect(() => s.reminders.markSent(t.id, 'remind')).toThrow(/no remind time/);
        expect(() => s.reminders.markSent('missing', 'due')).toThrow(/not found/);
      });
    });
  });
}

/** Free positions on the Board (blackboard). Same behaviour for every repository implementation. */
export function boardLayoutSuite(label: string, make: (now: () => Date) => Services): void {
  describe(`board layout (${label})`, () => {
    let s: Services;
    beforeEach(() => {
      s = make(fakeClock().now);
    });

    it('saves, moves and lists positions of tasks and milestones, without touching updatedAt', () => {
      const t = s.tasks.create({ title: 'x' });
      const m = s.milestones.create({ title: 'M', date: '2026-02-01T00:00:00Z' });
      expect(s.boardLayout.list()).toEqual([]);
      s.boardLayout.set([
        { kind: 'task', id: t.id, x: 1.5, y: -20 },
        { kind: 'milestone', id: m.id, x: 0, y: 0 },
      ]);
      s.boardLayout.set([{ kind: 'task', id: t.id, x: 300, y: 40 }]);
      const list = s.boardLayout.list();
      expect(list).toHaveLength(2);
      expect(list).toContainEqual({ kind: 'task', id: t.id, x: 300, y: 40 });
      expect(list).toContainEqual({ kind: 'milestone', id: m.id, x: 0, y: 0 });
      expect(s.tasks.get(t.id)!.updatedAt).toBe(t.updatedAt);
    });

    it('ignores items that no longer exist and rejects bad input without saving anything', () => {
      const t = s.tasks.create({ title: 'x' });
      s.boardLayout.set([
        { kind: 'task', id: 'gone', x: 1, y: 1 },
        { kind: 'milestone', id: 'gone', x: 1, y: 1 },
      ]);
      expect(s.boardLayout.list()).toEqual([]);
      const good = { kind: 'task' as const, id: t.id, x: 1, y: 1 };
      expect(() => s.boardLayout.set([good, { ...good, x: NaN }])).toThrow(/finite/);
      expect(() => s.boardLayout.set([good, { ...good, y: Infinity }])).toThrow(/finite/);
      expect(() => s.boardLayout.set([good, { ...good, kind: 'note' as never }])).toThrow(/kind/);
      expect(() => s.boardLayout.set('nope' as never)).toThrow(/list/);
      expect(s.boardLayout.list()).toEqual([]);
    });

    it('archiving keeps the position; purging a task or deleting a milestone removes it', () => {
      const t = s.tasks.create({ title: 'x' });
      const m = s.milestones.create({ title: 'M', date: '2026-02-01T00:00:00Z' });
      s.boardLayout.set([
        { kind: 'task', id: t.id, x: 5, y: 6 },
        { kind: 'milestone', id: m.id, x: 7, y: 8 },
      ]);
      s.tasks.delete(t.id);
      s.tasks.restore(t.id);
      expect(s.boardLayout.list()).toContainEqual({ kind: 'task', id: t.id, x: 5, y: 6 });
      s.milestones.delete(m.id);
      s.tasks.purge(t.id);
      expect(s.boardLayout.list()).toEqual([]);
    });

    it('createTaskAt creates the task at a spot; a bad position creates nothing', () => {
      const t = s.boardLayout.createTaskAt({ title: ' Idea ' }, { x: 10, y: 20 });
      expect(t).toMatchObject({ title: 'Idea', status: 'todo' });
      expect(s.boardLayout.list()).toEqual([{ kind: 'task', id: t.id, x: 10, y: 20 }]);
      expect(() => s.boardLayout.createTaskAt({ title: 'bad' }, { x: NaN, y: 0 })).toThrow(/finite/);
      expect(() => s.boardLayout.createTaskAt({ title: ' ' }, { x: 0, y: 0 })).toThrow(/title/);
      expect(s.tasks.list()).toHaveLength(1);
    });

    it('saves, replaces and resets the shape of an arrow, without touching updatedAt', () => {
      const m = s.milestones.create({ title: 'M', date: '2026-02-01T00:00:00Z' });
      const t = s.tasks.create({ title: 'x', milestoneId: m.id });
      const arrow = { taskId: t.id, milestoneId: m.id };
      s.boardLayout.setArrow({ ...arrow, points: [{ x: 0.1, y: -0.5 }, { x: 0.3, y: 1 }] });
      s.boardLayout.setArrow({ ...arrow, points: [{ x: 0.2, y: 0.25 }] });
      expect(s.boardLayout.listArrows()).toEqual([{ ...arrow, points: [{ x: 0.2, y: 0.25 }] }]);
      expect(s.tasks.get(t.id)!.updatedAt).toBe(t.updatedAt);
      s.boardLayout.setArrow({ ...arrow, points: [] });
      expect(s.boardLayout.listArrows()).toEqual([]);
    });

    it('ignores the shape of an arrow that does not exist and rejects bad points', () => {
      const m = s.milestones.create({ title: 'M', date: '2026-02-01T00:00:00Z' });
      const t = s.tasks.create({ title: 'x' });
      const points = [{ x: 0, y: 1 }];
      s.boardLayout.setArrow({ taskId: t.id, milestoneId: m.id, points });
      s.boardLayout.setArrow({ taskId: 'gone', milestoneId: m.id, points });
      s.tasks.update(t.id, { milestoneId: m.id });
      expect(() => s.boardLayout.setArrow({ taskId: t.id, milestoneId: m.id, points: [{ x: NaN, y: 0 }] })).toThrow(/finite/);
      expect(() => s.boardLayout.setArrow({ taskId: t.id, milestoneId: m.id, points: 'no' as never })).toThrow(/list/);
      expect(s.boardLayout.listArrows()).toEqual([]);
    });

    it('removing or changing the link resets the arrow; other changes to the task keep it', () => {
      const [a, b] = ['A', 'B'].map((title) => s.milestones.create({ title, date: '2026-02-01T00:00:00Z' }));
      const t = s.tasks.create({ title: 'x', milestoneId: a!.id });
      const shape = { taskId: t.id, milestoneId: a!.id, points: [{ x: 0, y: 1 }] };
      s.boardLayout.setArrow(shape);
      s.tasks.update(t.id, { title: 'y', milestoneId: a!.id });
      s.tasks.complete(t.id);
      expect(s.boardLayout.listArrows()).toEqual([shape]);
      s.tasks.update(t.id, { milestoneId: null });
      s.tasks.update(t.id, { milestoneId: a!.id });
      expect(s.boardLayout.listArrows()).toEqual([]);
      s.boardLayout.setArrow(shape);
      s.tasks.update(t.id, { milestoneId: b!.id });
      s.tasks.update(t.id, { milestoneId: a!.id });
      expect(s.boardLayout.listArrows()).toEqual([]);
    });

    it('an arrow shape goes away with its task or its milestone', () => {
      const ms = ['A', 'B'].map((title) => s.milestones.create({ title, date: '2026-02-01T00:00:00Z' }));
      const [a, b] = ms.map((m) => {
        const t = s.tasks.create({ title: m.title, milestoneId: m.id });
        s.boardLayout.setArrow({ taskId: t.id, milestoneId: m.id, points: [{ x: 0, y: 1 }] });
        return t;
      });
      s.tasks.delete(a!.id);
      expect(s.boardLayout.listArrows()).toHaveLength(2);
      s.tasks.purge(a!.id);
      expect(s.boardLayout.listArrows().map((x) => x.taskId)).toEqual([b!.id]);
      s.milestones.delete(ms[1]!.id);
      expect(s.boardLayout.listArrows()).toEqual([]);
    });
  });
}

/** Pure rule tests (no repository). */
export function pureReminderSuite(): void {
  describe('computeDueReminders (pure)', () => {
    const base: Task = {
      id: 't1',
      title: 'x',
      description: null,
      status: 'todo',
      categoryId: 'c',
      priority: 'med',
      dueAt: null,
      remindAt: '2026-01-01T10:00:00.000Z',
      position: 0,
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-01-01T00:00:00.000Z',
      completedAt: null,
      archivedAt: null,
      milestoneId: null,
    };

    it('is due exactly at the time, not before', () => {
      expect(computeDueReminders(new Date('2026-01-01T09:59:59.999Z'), [base], () => null)).toEqual([]);
      expect(computeDueReminders(new Date('2026-01-01T10:00:00.000Z'), [base], () => null)).toHaveLength(1);
    });

    it('skips when already sent for that exact time', () => {
      const now = new Date('2026-01-02T00:00:00Z');
      expect(computeDueReminders(now, [base], () => '2026-01-01T10:00:00.000Z')).toEqual([]);
      expect(computeDueReminders(now, [base], () => '2026-01-01T09:00:00.000Z')).toHaveLength(1);
    });
  });
}
