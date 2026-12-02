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
