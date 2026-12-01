import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from '../../app/App.js';
import { createFakeApi, type FakeApi } from '../../test/fakeApi.js';

vi.setConfig({ testTimeout: 15000 });

let fake: FakeApi;
beforeEach(async () => {
  fake = createFakeApi();
  await fake.api.app.setSettings({ lastView: 'archive' });
});

describe('archive view', () => {
  it('is a registered view listing archived tasks newest first', async () => {
    const a = fake.board.tasks.create({ title: 'first archived' });
    const b = fake.board.tasks.create({ title: 'second archived' });
    fake.board.tasks.create({ title: 'still active' });
    fake.board.tasks.delete(a.id);
    await new Promise((r) => setTimeout(r, 5)); // distinct archivedAt timestamps
    fake.board.tasks.delete(b.id);
    render(<App api={fake.api} />);
    const list = await screen.findByRole('list', { name: 'Archive' });
    expect(within(list).getAllByRole('article').map((x) => x.getAttribute('aria-label'))).toEqual([
      'second archived',
      'first archived',
    ]);
    expect(screen.getByRole('button', { name: 'Archive', current: 'page' })).toBeInTheDocument();
  });

  it('restores a task back to the board', async () => {
    const task = fake.board.tasks.create({ title: 'bring back' });
    fake.board.tasks.delete(task.id);
    render(<App api={fake.api} />);
    await userEvent.click(await screen.findByRole('button', { name: 'Restore' }));
    await waitFor(() => expect(fake.board.tasks.get(task.id)!.archivedAt).toBeNull());
    expect(await screen.findByText('Task restored')).toBeInTheDocument();
    expect(screen.getByText(/The archive is empty/)).toBeInTheDocument();
  });

  it('deletes permanently only after confirming', async () => {
    const task = fake.board.tasks.create({ title: 'gone' });
    fake.board.notes.add(task.id, 'n', 'me');
    fake.board.tasks.delete(task.id);
    render(<App api={fake.api} />);
    await userEvent.click(await screen.findByRole('button', { name: 'Delete permanently' }));
    const dialog = await screen.findByRole('dialog', { name: 'Confirm' });
    await userEvent.click(within(dialog).getByRole('button', { name: 'Cancel' }));
    expect(fake.board.tasks.get(task.id)).not.toBeNull();

    await userEvent.click(screen.getByRole('button', { name: 'Delete permanently' }));
    const again = await screen.findByRole('dialog', { name: 'Confirm' });
    await userEvent.click(within(again).getByRole('button', { name: 'Delete permanently' }));
    await waitFor(() => expect(fake.board.tasks.get(task.id)).toBeNull());
    expect(fake.board.notes.listForTask(task.id)).toEqual([]);
  });

  it('"Delete all" empties the archive after confirming', async () => {
    const ids = ['one', 'two', 'three'].map((title) => {
      const task = fake.board.tasks.create({ title });
      fake.board.tasks.delete(task.id);
      return task.id;
    });
    const active = fake.board.tasks.create({ title: 'still active' });
    render(<App api={fake.api} />);
    await userEvent.click(await screen.findByRole('button', { name: 'Delete all (3)' }));
    const dialog = await screen.findByRole('dialog', { name: 'Confirm' });
    expect(dialog).toHaveTextContent('Delete all 3 archived tasks permanently?');
    await userEvent.click(within(dialog).getByRole('button', { name: 'Cancel' }));
    expect(ids.every((id) => fake.board.tasks.get(id))).toBe(true);

    await userEvent.click(screen.getByRole('button', { name: 'Delete all (3)' }));
    const again = await screen.findByRole('dialog', { name: 'Confirm' });
    await userEvent.click(within(again).getByRole('button', { name: 'Delete permanently' }));
    await waitFor(() => expect(ids.map((id) => fake.board.tasks.get(id))).toEqual([null, null, null]));
    expect(await screen.findByText('3 tasks deleted permanently')).toBeInTheDocument();
    expect(await screen.findByText(/The archive is empty/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Delete all/ })).toBeNull();
    expect(fake.board.tasks.get(active.id)).not.toBeNull();
  });

  it('"Delete all" only deletes what the filter shows', async () => {
    const work = fake.board.categories.findByName('Work')!;
    const report = fake.board.tasks.create({ title: 'Report', categoryId: work.id });
    const groceries = fake.board.tasks.create({ title: 'Groceries' });
    fake.board.tasks.delete(report.id);
    fake.board.tasks.delete(groceries.id);
    render(<App api={fake.api} />);
    await screen.findByRole('button', { name: 'Delete all (2)' });
    const chips = screen.getByRole('toolbar', { name: 'Filter by category' });
    await userEvent.click(within(chips).getByRole('button', { name: 'Work' }));
    await userEvent.click(await screen.findByRole('button', { name: 'Delete all (1)' }));
    const dialog = await screen.findByRole('dialog', { name: 'Confirm' });
    expect(dialog).toHaveTextContent('Only the tasks shown by the current filter are deleted.');
    await userEvent.click(within(dialog).getByRole('button', { name: 'Delete permanently' }));
    await waitFor(() => expect(fake.board.tasks.get(report.id)).toBeNull());
    expect(fake.board.tasks.get(groceries.id)).not.toBeNull();
  });

  it('shows tasks archived by another process live', async () => {
    const task = fake.board.tasks.create({ title: 'archived by claude' });
    render(<App api={fake.api} />);
    await screen.findByText(/The archive is empty/);
    fake.external((b) => b.tasks.delete(task.id));
    expect(await screen.findByRole('article', { name: 'archived by claude' })).toBeInTheDocument();
  });
});

describe('export', () => {
  it('the header button exports and reports where the file went', async () => {
    render(<App api={fake.api} />);
    await userEvent.click(await screen.findByRole('button', { name: 'Export JSON' }));
    expect(await screen.findByText('Exported to C:\\Users\\me\\Documents\\taskboard-export.json')).toBeInTheDocument();
  });

  it('cancelling the save dialog shows nothing', async () => {
    fake.exported = null;
    render(<App api={fake.api} />);
    await userEvent.click(await screen.findByRole('button', { name: 'Export JSON' }));
    await new Promise((r) => setTimeout(r, 50));
    expect(screen.queryByText(/Exported to/)).toBeNull();
  });
});
