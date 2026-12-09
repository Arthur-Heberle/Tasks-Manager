import { act, cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it } from 'vitest';
import { createFakeApi, type FakeApi } from '../test/fakeApi.js';
import { App } from './App.js';
import { acceleratorFromEvent, keyFromCode } from './hotkey.js';

let fake: FakeApi;

beforeEach(() => {
  fake = createFakeApi();
});

const key = (code: string, mods: Partial<Record<'ctrlKey' | 'altKey' | 'shiftKey' | 'metaKey', boolean>> = {}) => ({
  code,
  ctrlKey: false,
  altKey: false,
  shiftKey: false,
  metaKey: false,
  ...mods,
});

describe('hotkey recording', () => {
  it('maps physical keys to accelerator keys', () => {
    expect(keyFromCode('KeyT')).toBe('T');
    expect(keyFromCode('Digit7')).toBe('7');
    expect(keyFromCode('F11')).toBe('F11');
    expect(keyFromCode('ArrowUp')).toBe('Up');
    expect(keyFromCode('Slash')).toBe('/');
    expect(keyFromCode('ControlLeft')).toBeNull();
  });

  it('builds a canonical accelerator and needs Ctrl, Alt or Win', () => {
    expect(acceleratorFromEvent(key('Space', { ctrlKey: true, altKey: true }))).toBe('Control+Alt+Space');
    expect(acceleratorFromEvent(key('KeyK', { metaKey: true, shiftKey: true }))).toBe('Shift+Super+K');
    expect(acceleratorFromEvent(key('KeyK', { shiftKey: true }))).toBeNull();
    expect(acceleratorFromEvent(key('KeyK'))).toBeNull();
  });

  it('Settings records and saves a new hotkey, and shows conflicts', async () => {
    fake.takenHotkeys.add('Alt+X');
    render(<App api={fake.api} />);
    await userEvent.click(await screen.findByRole('button', { name: 'Settings' }));
    await userEvent.click(within(screen.getByRole('navigation', { name: 'Settings sections' })).getByRole('button', { name: 'System' }));
    const field = screen.getByRole('button', { name: /Show\/hide hotkey: Ctrl\+Alt\+Space/ });

    await userEvent.click(field);
    await userEvent.keyboard('{Alt>}x{/Alt}');
    expect(await screen.findByRole('alert')).toHaveTextContent('Alt+X is already used');
    expect((await fake.api.app.getSettings()).hotkey).toBe('Control+Alt+Space');

    await userEvent.click(field);
    await userEvent.keyboard('{Control>}{Shift>}k{/Shift}{/Control}');
    await waitFor(async () => expect((await fake.api.app.getSettings()).hotkey).toBe('Control+Shift+K'));
    expect(fake.registeredHotkeys).toEqual(['Control+Shift+K']);
    expect(screen.getByText('Ctrl+Shift+K')).toBeInTheDocument();

    await userEvent.click(screen.getByRole('button', { name: 'Reset' }));
    await waitFor(async () => expect((await fake.api.app.getSettings()).hotkey).toBe('Control+Alt+Space'));
  });

  it('pauses the global hotkey while recording, so pressing the current combo records it', async () => {
    render(<App api={fake.api} />);
    await userEvent.click(await screen.findByRole('button', { name: 'Settings' }));
    await userEvent.click(within(screen.getByRole('navigation', { name: 'Settings sections' })).getByRole('button', { name: 'System' }));
    const field = screen.getByRole('button', { name: /Show\/hide hotkey/ });

    await userEvent.click(field);
    await waitFor(() => expect(fake.hotkeyPauses).toEqual([true]));
    await userEvent.keyboard('{Escape}');
    await waitFor(() => expect(fake.hotkeyPauses).toEqual([true, false]));

    await userEvent.click(field);
    await userEvent.keyboard('{Control>}{Alt>}{ }{/Alt}{/Control}'); // the current combo
    await waitFor(() => expect(fake.hotkeyPauses).toEqual([true, false, true, false]));
    expect((await fake.api.app.getSettings()).hotkey).toBe('Control+Alt+Space');
    expect(screen.queryByRole('alert')).toBeNull();
  });
});

describe('widget mode in settings', () => {
  it('switches between on-desktop and always-on-top', async () => {
    render(<App api={fake.api} />);
    await userEvent.click(await screen.findByRole('button', { name: 'Settings' }));
    await userEvent.click(within(screen.getByRole('navigation', { name: 'Settings sections' })).getByRole('button', { name: 'Widget' }));
    const onTop = screen.getByRole('button', { name: 'Always on top' });
    expect(screen.getByRole('button', { name: 'On desktop' })).toHaveAttribute('aria-pressed', 'true');
    await userEvent.click(onTop);
    await waitFor(async () => expect((await fake.api.app.getSettings()).widgetMode).toBe('always-on-top'));
    expect(onTop).toHaveAttribute('aria-pressed', 'true');
  });
});

describe('main → renderer events', () => {
  it('onOpenTask opens the task drawer', async () => {
    const task = fake.board.tasks.create({ title: 'From a notification' });
    render(<App api={fake.api} />);
    await screen.findByRole('article', { name: 'From a notification' });
    act(() => fake.emitOpenTask(task.id));
    expect(await screen.findByRole('dialog', { name: 'From a notification' })).toBeInTheDocument();
  });

  it('switching views closes the task drawer', async () => {
    const task = fake.board.tasks.create({ title: 'Open me' });
    render(<App api={fake.api} />);
    await screen.findByRole('article', { name: 'Open me' });
    act(() => fake.emitOpenTask(task.id));
    expect(await screen.findByRole('dialog', { name: 'Open me' })).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Roadmap' }));
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Open me' })).toBeNull());
    expect(document.querySelector('.app--drawer')).toBeNull();
  });

  it('onNewTask switches to the board and focuses quick-add', async () => {
    await fake.api.app.setSettings({ lastView: 'archive' });
    render(<App api={fake.api} />);
    await screen.findByRole('button', { name: 'Archive', current: 'page' });
    act(() => fake.emitNewTask());
    const input = await screen.findByRole('textbox', { name: 'Add a task…' });
    await waitFor(() => expect(input).toHaveFocus());
    expect((await fake.api.app.getSettings()).lastView).toBe('board');
  });
});

describe('category filter survives re-creating the window', () => {
  it('saves the chips and restores them on the next mount', async () => {
    const work = fake.board.categories.findByName('Work')!;
    fake.board.tasks.create({ title: 'Report', categoryId: work.id });
    fake.board.tasks.create({ title: 'Groceries' });
    render(<App api={fake.api} />);
    await screen.findByRole('article', { name: 'Groceries' });
    const chips = screen.getByRole('toolbar', { name: 'Filter by category' });
    await userEvent.click(within(chips).getByRole('button', { name: 'Work' }));
    await waitFor(async () => expect((await fake.api.app.getSettings()).categoryFilter).toEqual([work.id]));

    cleanup(); // window destroyed in the tray, then shown again
    render(<App api={fake.api} />);
    await screen.findByRole('article', { name: 'Report' });
    expect(screen.queryByRole('article', { name: 'Groceries' })).toBeNull();
  });

  it('ignores saved ids of categories that no longer exist', async () => {
    await fake.api.app.setSettings({ categoryFilter: ['gone'] });
    fake.board.tasks.create({ title: 'Groceries' });
    render(<App api={fake.api} />);
    expect(await screen.findByRole('article', { name: 'Groceries' })).toBeInTheDocument();
  });
});
