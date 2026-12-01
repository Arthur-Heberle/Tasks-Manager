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
