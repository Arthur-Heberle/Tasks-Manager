import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from '../../app/App.js';
import { createFakeApi, type FakeApi } from '../../test/fakeApi.js';

vi.setConfig({ testTimeout: 15000 });

// jsdom has no layout: the canvas needs sizes and a transform matrix (after React Flow's testing guide).
beforeAll(() => {
  vi.stubGlobal(
    'ResizeObserver',
    class {
      constructor(private readonly cb: (entries: { target: Element }[]) => void) {}
      observe(target: Element) {
        setTimeout(() => this.cb([{ target }]), 0);
      }
      unobserve() {}
      disconnect() {}
    },
  );
  vi.stubGlobal(
    'DOMMatrixReadOnly',
    class {
      m22: number;
      constructor(transform?: string) {
        this.m22 = Number(/scale\(([\d.]+)\)/.exec(transform ?? '')?.[1] ?? 1);
      }
    },
  );
  vi.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockReturnValue(240);
  vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockReturnValue(100);
  (SVGElement.prototype as unknown as { getBBox: () => object }).getBBox = () => ({ x: 0, y: 0, width: 0, height: 0 });
});
afterAll(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

let fake: FakeApi;
beforeEach(async () => {
  fake = createFakeApi();
  await fake.api.app.setSettings({ lastView: 'blackboard' });
});

const milestone = (title: string, categoryId?: string) =>
  fake.board.milestones.create({ title, date: '2027-02-01T12:00:00Z', categoryId });
const card = (title: string) => screen.findByRole('article', { name: title });
const arrows = () => screen.queryAllByTestId('arrow');
const hit = (task: string) => screen.getByLabelText(new RegExp(`^Arrow from “${task}”`)).querySelector('.bb-arrow__hit')!;
const pane = () => document.querySelector('.react-flow__pane')!;

describe('Board (blackboard)', () => {
  it('tabs are Kanban, Board, Roadmap, Archive; a saved "board" view still opens the Kanban', async () => {
    await fake.api.app.setSettings({ lastView: 'board' });
    render(<App api={fake.api} />);
    const nav = await screen.findByRole('navigation', { name: 'Views' });
    expect(within(nav).getAllByRole('button').map((b) => b.textContent)).toEqual(['Kanban', 'Board', 'Roadmap', 'Archive']);
    expect(within(nav).getByRole('button', { name: 'Kanban' })).toHaveAttribute('aria-current', 'page');
    expect(await screen.findByRole('region', { name: 'To do' })).toBeInTheDocument();
    await userEvent.click(within(nav).getByRole('button', { name: 'Board' }));
    expect(await screen.findByText('Double-click anywhere to add a task.')).toBeInTheDocument();
  });

  it('shows every task and milestone, saves a first position for each, and keeps the saved ones', async () => {
    const m = milestone('Launch');
    const old = fake.board.tasks.create({ title: 'Placed' });
    fake.board.tasks.create({ title: 'New one', milestoneId: m.id });
    fake.board.boardLayout.set([{ kind: 'task', id: old.id, x: 1234, y: -50 }]);
    render(<App api={fake.api} />);
    await card('Placed');
    await card('New one');
    expect(screen.getByRole('button', { name: /^Milestone “Launch”/ })).toBeInTheDocument();
    await waitFor(() => expect(fake.board.boardLayout.list()).toHaveLength(3));
    expect(fake.board.boardLayout.list()).toContainEqual({ kind: 'task', id: old.id, x: 1234, y: -50 });
  });

  it('double-click opens a blank card; Enter creates the task on that spot with the default due date', async () => {
    render(<App api={fake.api} />);
    await screen.findByText('Double-click anywhere to add a task.');
    fireEvent.doubleClick(pane(), { clientX: 500, clientY: 300 });
    const input = await screen.findByRole('textbox', { name: 'New task title', hidden: true });
    fireEvent.change(input, { target: { value: ' Buy chalk ' } });
    fireEvent.keyDown(input, { key: 'Enter' });
    await card('Buy chalk');
    const [task] = fake.board.tasks.list();
    expect(task).toMatchObject({ title: 'Buy chalk', status: 'todo' });
    expect(task!.dueAt).not.toBeNull();
    // Centred on the pointer; never auto-placed somewhere else.
    expect(fake.board.boardLayout.list()).toEqual([{ kind: 'task', id: task!.id, x: 500 - 120, y: 300 - 55 }]);
    expect(screen.queryByRole('textbox', { name: 'New task title', hidden: true })).toBeNull();
  });

  it('Esc or an empty title creates nothing; clicking away with text saves', async () => {
    render(<App api={fake.api} />);
    await screen.findByText('Double-click anywhere to add a task.');
    const open = async () => {
      fireEvent.doubleClick(pane(), { clientX: 10, clientY: 10 });
      return screen.findByRole('textbox', { name: 'New task title', hidden: true });
    };
    let input = await open();
    fireEvent.change(input, { target: { value: 'nope' } });
    fireEvent.keyDown(input, { key: 'Escape' });
    await waitFor(() => expect(input).not.toBeInTheDocument());
    input = await open();
    fireEvent.keyDown(input, { key: 'Enter' });
    await waitFor(() => expect(input).not.toBeInTheDocument());
    expect(fake.board.tasks.list()).toEqual([]);
    input = await open();
    fireEvent.change(input, { target: { value: 'kept' } });
    fireEvent.blur(input);
    await card('kept');
    expect(fake.board.tasks.list()).toHaveLength(1);
  });

  it('draws one arrow per linked task; click then Unlink resets it, Undo brings it back with its shape', async () => {
    const m = milestone('Launch');
    const a = fake.board.tasks.create({ title: 'A', milestoneId: m.id });
    fake.board.tasks.create({ title: 'B', milestoneId: m.id });
    fake.board.tasks.create({ title: 'Loose' });
    const shape = { taskId: a.id, milestoneId: m.id, points: [{ x: 0, y: 0.3 }] };
    fake.board.boardLayout.setArrow(shape);
    render(<App api={fake.api} />);
    await waitFor(() => expect(arrows()).toHaveLength(2));
    fireEvent.click(hit('A'));
    expect(fake.board.tasks.get(a.id)!.milestoneId).toBe(m.id);
    fireEvent.click(await screen.findByRole('button', { name: 'Unlink “A” from “Launch”' }));
    await waitFor(() => expect(fake.board.tasks.get(a.id)!.milestoneId).toBeNull());
    await waitFor(() => expect(arrows()).toHaveLength(1));
    expect(fake.board.boardLayout.listArrows()).toEqual([]);
    await userEvent.click(await screen.findByRole('button', { name: 'Undo' }));
    await waitFor(() => expect(fake.board.boardLayout.listArrows()).toEqual([shape]));
    await waitFor(() => expect(fake.board.tasks.get(a.id)!.milestoneId).toBe(m.id));
    await waitFor(() => expect(arrows()).toHaveLength(2));
  });

  it('dragging an arrow bends it, dragging again adds a bend, double-clicking a dot removes one; all saved', async () => {
    await fake.api.app.setSettings({ blackboardViewport: { x: 0, y: 0, zoom: 1 } });
    const m = milestone('Launch');
    const a = fake.board.tasks.create({ title: 'A', milestoneId: m.id });
    fake.board.boardLayout.set([
      { kind: 'task', id: a.id, x: 0, y: 0 },
      { kind: 'milestone', id: m.id, x: 800, y: 0 },
    ]);
    render(<App api={fake.api} />);
    await waitFor(() => expect(arrows()).toHaveLength(1));
    const dragLine = (x: number, y: number, toX: number, toY: number) => {
      fireEvent.pointerDown(hit('A'), { button: 0, clientX: x, clientY: y });
      fireEvent.pointerMove(hit('A'), { clientX: toX, clientY: toY });
      fireEvent.pointerUp(hit('A'), { clientX: toX, clientY: toY });
    };
    const saved = () => fake.board.boardLayout.listArrows()[0]?.points ?? [];

    dragLine(500, 50, 501, 51); // a shaky click is not a drag
    expect(screen.queryByRole('button', { name: 'Bend 1' })).toBeNull();
    dragLine(500, 50, 520, 250);
    await waitFor(() => expect(saved()).toEqual([{ x: 0, y: 0.25 }]));
    expect(fake.board.tasks.get(a.id)!.milestoneId).toBe(m.id);
    dragLine(700, 180, 720, -110);
    await waitFor(() => expect(saved()).toEqual([{ x: 0, y: 0.25 }, { x: 0.25, y: -0.2 }]));

    fireEvent.doubleClick(screen.getByRole('button', { name: 'Bend 1', hidden: true }));
    await waitFor(() => expect(saved()).toEqual([{ x: 0.25, y: -0.2 }]));
    expect(screen.queryByRole('button', { name: 'Remove this bend' })).toBeNull();

    // A new bend is the active one: Delete removes it, and so does its own ×. The link always stays.
    dragLine(300, 20, 320, 210);
    await waitFor(() => expect(saved()).toHaveLength(2));
    fireEvent.keyDown(screen.getByRole('searchbox'), { key: 'Delete' }); // typing somewhere else
    expect(saved()).toHaveLength(2);
    fireEvent.keyDown(window, { key: 'Delete' });
    await waitFor(() => expect(saved()).toEqual([{ x: 0.25, y: -0.2 }]));
    dragLine(300, 20, 320, 210);
    await waitFor(() => expect(saved()).toHaveLength(2));
    fireEvent.click(await screen.findByRole('button', { name: 'Remove this bend' }));
    await waitFor(() => expect(saved()).toEqual([{ x: 0.25, y: -0.2 }]));
    expect(fake.board.tasks.get(a.id)!.milestoneId).toBe(m.id);
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(screen.queryByRole('button', { name: 'Bend 1', hidden: true })).toBeNull();
  });

  it('has its own saved filter; a milestone stays while a visible task links to it', async () => {
    const study = fake.board.categories.findByName('Study')!;
    const work = fake.board.categories.findByName('Work')!;
    const m = milestone('Exam', work.id);
    milestone('Other', work.id);
    fake.board.tasks.create({ title: 'Read', categoryId: study.id, milestoneId: m.id });
    fake.board.tasks.create({ title: 'Report', categoryId: work.id });
    render(<App api={fake.api} />);
    await card('Report');
    const chips = screen.getByRole('toolbar', { name: 'Filter by category' });
    await userEvent.click(within(chips).getByRole('button', { name: 'Study' }));
    await waitFor(() => expect(screen.queryByRole('article', { name: 'Report' })).toBeNull());
    await card('Read');
    expect(screen.getByRole('button', { name: /“Exam”/ })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /“Other”/ })).toBeNull();
    await waitFor(() => expect(arrows()).toHaveLength(1));
    const saved = await fake.api.app.getSettings();
    expect(saved.blackboardCategoryFilter).toEqual([study.id]);
    expect(saved.categoryFilter).toEqual([]);
  });

  it('a click opens the drawer, Ctrl+click only selects; a milestone click opens its dialog', async () => {
    milestone('Launch');
    fake.board.tasks.create({ title: 'Open me' });
    render(<App api={fake.api} />);
    const c = await card('Open me');
    fireEvent.click(c, { ctrlKey: true });
    expect(screen.queryByRole('dialog')).toBeNull();
    fireEvent.click(c);
    expect(await screen.findByRole('dialog', { name: 'Open me' })).toBeInTheDocument();
    await userEvent.keyboard('{Escape}');
    fireEvent.click(screen.getByRole('button', { name: /^Milestone “Launch”/ }));
    expect(await screen.findByRole('dialog', { name: 'Edit milestone' })).toBeInTheDocument();
  });

  const pressDelete = () => fireEvent.keyDown(window, { key: 'Delete' });
  // The canvas follows the Ctrl key itself, not the click's ctrlKey.
  const select = (el: HTMLElement) => {
    fireEvent.keyDown(document, { key: 'Control' });
    fireEvent.click(el, { ctrlKey: true });
    fireEvent.keyUp(document, { key: 'Control' });
  };
  const marker = (title: string) => screen.getByRole('button', { name: new RegExp(`^Milestone “${title}”`) });

  it('Delete archives the selected tasks; Undo brings them back to their spot', async () => {
    const [a, b] = ['A', 'B', 'C'].map((title) => fake.board.tasks.create({ title }));
    fake.board.boardLayout.set([{ kind: 'task', id: a!.id, x: 700, y: 40 }]);
    render(<App api={fake.api} />);
    select(await card('A'));
    select(await card('B'));
    fireEvent.keyDown(screen.getByRole('searchbox'), { key: 'Delete' }); // typing somewhere else
    expect(fake.board.tasks.list()).toHaveLength(3);
    pressDelete();
    await waitFor(() => expect(fake.board.tasks.list().map((x) => x.title)).toEqual(['C']));
    expect(await screen.findByText('2 tasks archived')).toBeInTheDocument();
    expect(fake.board.tasks.get(b!.id)!.archivedAt).not.toBeNull();
    await userEvent.click(screen.getByRole('button', { name: 'Undo' }));
    await card('A');
    await card('B');
    expect(fake.board.boardLayout.list()).toContainEqual({ kind: 'task', id: a!.id, x: 700, y: 40 });
  });

  it('Delete asks once before deleting milestones; Cancel keeps everything', async () => {
    const m = milestone('Launch');
    const kept = fake.board.tasks.create({ title: 'Linked', milestoneId: m.id });
    fake.board.tasks.create({ title: 'Selected' });
    render(<App api={fake.api} />);
    select(await card('Selected'));
    select(marker('Launch'));
    pressDelete();
    const cancel = await screen.findByRole('button', { name: 'Cancel' });
    pressDelete(); // nothing while it asks
    await userEvent.click(cancel);
    expect(fake.board.milestones.list()).toHaveLength(1);
    expect(fake.board.tasks.list()).toHaveLength(2);
    pressDelete();
    expect(await screen.findByText('Delete the selected milestone? Its tasks stay.')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Delete' }));
    await waitFor(() => expect(fake.board.tasks.list().map((x) => x.title)).toEqual(['Linked']));
    expect(fake.board.milestones.list()).toEqual([]);
    expect(fake.board.tasks.get(kept.id)!.milestoneId).toBeNull();
  });

  it('Esc, or selecting an arrow, clears the selection, so Delete removes nothing', async () => {
    const m = milestone('Launch');
    fake.board.tasks.create({ title: 'A', milestoneId: m.id });
    render(<App api={fake.api} />);
    const selected = () => document.querySelectorAll('.bb-task.is-selected').length;
    select(await card('A'));
    await waitFor(() => expect(selected()).toBe(1));
    fireEvent.keyDown(window, { key: 'Escape' });
    await waitFor(() => expect(selected()).toBe(0));
    select(await card('A'));
    await waitFor(() => expect(selected()).toBe(1));
    await waitFor(() => expect(arrows()).toHaveLength(1));
    fireEvent.click(hit('A'));
    await waitFor(() => expect(selected()).toBe(0));
    pressDelete();
    expect(fake.board.tasks.list()).toHaveLength(1);
    expect(fake.board.milestones.list()).toHaveLength(1);
  });

  it('a milestone shows as done once all its tasks are, and goes back when one is reopened', async () => {
    const m = milestone('Launch');
    const a = fake.board.tasks.create({ title: 'A', milestoneId: m.id });
    fake.board.tasks.complete(fake.board.tasks.create({ title: 'B', milestoneId: m.id }).id);
    render(<App api={fake.api} />);
    await card('A');
    expect(marker('Launch')).not.toHaveAccessibleName(/done$/);
    fireEvent.click(within(await card('A')).getByRole('checkbox'));
    await waitFor(() => expect(marker('Launch')).toHaveAccessibleName(/, done$/));
    act(() => void fake.external((x) => x.tasks.uncomplete(a.id)));
    await waitFor(() => expect(marker('Launch')).not.toHaveAccessibleName(/done$/));
  });

  it('a task made by Claude appears live, gets a spot, and moves nothing else', async () => {
    fake.board.tasks.create({ title: 'Mine' });
    render(<App api={fake.api} />);
    await card('Mine');
    await waitFor(() => expect(fake.board.boardLayout.list()).toHaveLength(1));
    const [mine] = fake.board.boardLayout.list();
    act(() => void fake.external((b) => b.tasks.create({ title: 'From Claude' })));
    await card('From Claude');
    await waitFor(() => expect(fake.board.boardLayout.list()).toHaveLength(2));
    expect(fake.board.boardLayout.list()).toContainEqual(mine);
  });
});
