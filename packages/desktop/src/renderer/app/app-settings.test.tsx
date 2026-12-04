import { cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createFakeApi, type FakeApi } from '../test/fakeApi.js';
import { App } from './App.js';

let fake: FakeApi;

beforeEach(() => {
  fake = createFakeApi();
});

afterEach(cleanup);

async function openSettings() {
  render(<App api={fake.api} />);
  await userEvent.click(await screen.findByRole('button', { name: 'Settings' }));
}

// The tray's options are also in Settings, because some Linux desktops (and WSL) have no tray.
describe('app options in settings', () => {
  it('turns the widget on and off', async () => {
    await openSettings();
    const box = await screen.findByRole('checkbox', { name: 'Show the widget' });
    await waitFor(() => expect(box).toBeEnabled());
    expect(box).not.toBeChecked();
    await userEvent.click(box);
    await waitFor(async () => expect((await fake.api.app.getSettings()).widgetEnabled).toBe(true));
    expect(box).toBeChecked();
    await userEvent.click(box);
    await waitFor(async () => expect((await fake.api.app.getSettings()).widgetEnabled).toBe(false));
  });

  it('shows the widget state as it is now (e.g. changed from the tray)', async () => {
    await fake.api.app.toggleWidget();
    await openSettings();
    await waitFor(() => expect(screen.getByRole('checkbox', { name: 'Show the widget' })).toBeChecked());
  });

  it('turns start at login off and on', async () => {
    await openSettings();
    const box = await screen.findByRole('checkbox', { name: /^Start (with Windows|at login)$/ });
    await waitFor(() => expect(box).toBeChecked());
    await userEvent.click(box);
    await waitFor(() => expect(fake.autoStart.enabled).toBe(false));
    expect(box).not.toBeChecked();
    await userEvent.click(box);
    await waitFor(() => expect(fake.autoStart.enabled).toBe(true));
  });

  it('disables start at login outside the installed app', async () => {
    fake.autoStart.available = false;
    await openSettings();
    const box = await screen.findByRole('checkbox', { name: /\(installed app only\)$/ });
    expect(box).toBeDisabled();
    expect(box).not.toBeChecked();
  });

  it('quits the app', async () => {
    await openSettings();
    await userEvent.click(screen.getByRole('button', { name: 'Quit TaskBoard' }));
    await waitFor(() => expect(fake.quits).toBe(1));
  });
});

describe('app options over IPC', () => {
  it('validates setAutoStart and reports the new state', async () => {
    await expect(fake.api.app.setAutoStart('yes' as unknown as boolean)).rejects.toThrow('true or false');
    expect(await fake.api.app.setAutoStart(false)).toEqual({ available: true, enabled: false });
    expect(await fake.api.app.getAutoStart()).toEqual({ available: true, enabled: false });
  });
});

describe('sort rules in settings', () => {
  const rules = async () => (await fake.api.app.getSettings()).taskSortRules;

  it('adds rules (the first one turns sorting on), changes field and direction, reorders and removes', async () => {
    await openSettings();
    const enabled = await screen.findByRole('checkbox', { name: /^Sort the board/ });
    expect(enabled).toBeDisabled();
    const add = screen.getByRole('button', { name: 'Add rule' });

    await userEvent.click(add);
    await waitFor(async () => expect(await rules()).toEqual([{ field: 'priority', direction: 'asc' }]));
    expect((await fake.api.app.getSettings()).taskSortEnabled).toBe(true);
    expect(enabled).toBeChecked();

    await userEvent.click(add);
    await waitFor(async () => expect(await rules()).toHaveLength(2));
    await userEvent.selectOptions(screen.getByRole('combobox', { name: 'Rule 2: Sort by' }), 'Title');
    await userEvent.click(screen.getByRole('button', { name: 'A–Z' }));
    await waitFor(async () =>
      expect(await rules()).toEqual([
        { field: 'priority', direction: 'asc' },
        { field: 'title', direction: 'desc' },
      ]),
    );
    // A field already used is not offered by another rule.
    const first = screen.getByRole('combobox', { name: 'Rule 1: Sort by' });
    expect([...first.querySelectorAll('option')].map((o) => o.textContent)).not.toContain('Title');

    await userEvent.click(screen.getByRole('button', { name: 'Move rule up (2)' }));
    await waitFor(async () =>
      expect((await rules()).map((r) => r.field)).toEqual(['title', 'priority']),
    );
    await userEvent.click(screen.getByRole('button', { name: 'Remove rule (1)' }));
    await waitFor(async () => expect(await rules()).toEqual([{ field: 'priority', direction: 'asc' }]));

    await userEvent.click(screen.getByRole('checkbox', { name: 'Sort Done too' }));
    await waitFor(async () => expect((await fake.api.app.getSettings()).taskSortDone).toBe(true));
    await userEvent.click(enabled);
    await waitFor(async () => expect((await fake.api.app.getSettings()).taskSortEnabled).toBe(false));
  });
});

describe('default due date in settings', () => {
  it('is on with 1 day by default; changes the days, turns it off (None) and back on', async () => {
    await openSettings();
    const box = await screen.findByRole('checkbox', { name: 'Give new tasks a due date' });
    const days = screen.getByRole('spinbutton', { name: 'days after creation, at 09:00' });
    expect(box).toBeChecked();
    expect(days).toHaveValue(1);

    await userEvent.clear(days);
    await userEvent.type(days, '3{Enter}');
    await waitFor(async () => expect((await fake.api.app.getSettings()).defaultDueDays).toBe(3));

    await userEvent.click(box);
    await waitFor(async () => expect((await fake.api.app.getSettings()).defaultDueDays).toBeNull());
    expect(days).toBeDisabled();

    await userEvent.click(box);
    await waitFor(async () => expect((await fake.api.app.getSettings()).defaultDueDays).toBe(3));
  });

  it('an invalid number is not saved and goes back to the saved one', async () => {
    await openSettings();
    const days = await screen.findByRole('spinbutton', { name: 'days after creation, at 09:00' });
    await userEvent.clear(days);
    await userEvent.type(days, '400{Enter}');
    expect(days).toHaveValue(1);
    expect((await fake.api.app.getSettings()).defaultDueDays).toBe(1);
  });
});
