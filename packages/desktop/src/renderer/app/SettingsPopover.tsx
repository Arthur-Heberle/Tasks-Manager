import { SORT_FIELDS, type SortField, type SortRule } from '@taskboard/core/sort';
import { useEffect, useState } from 'react';
import {
  SWITCHERS,
  THEMES,
  WIDGET_MODES,
  type AutoStartStatus,
  type Priority,
  type UpdateStatus,
} from '../../shared/api.js';
import { DEFAULT_HOTKEY, formatAccelerator } from '../../shared/hotkey.js';
import { acceleratorFromEvent } from './hotkey.js';
import { Popover } from '../views/shared/Popover.js';
import { useSettings } from './settings.js';
import { t } from './strings.js';

const PRIORITIES: Priority[] = ['high', 'med', 'low'];

export function SettingsPopover({ anchor, onClose }: { anchor: HTMLElement; onClose: () => void }) {
  const { settings, update } = useSettings();
  const [days, setDays] = useState(String(settings.autoArchiveDays));
  useEffect(() => setDays(String(settings.autoArchiveDays)), [settings.autoArchiveDays]);

  const saveDays = () => {
    const n = Number(days);
    if (Number.isInteger(n) && n >= 1 && n <= 365) {
      if (n !== settings.autoArchiveDays) void update({ autoArchiveDays: n });
    } else setDays(String(settings.autoArchiveDays));
  };

  return (
    <Popover anchor={anchor} onClose={onClose} align="end" label={t.settings.title}>
      <div className="settings">
        <fieldset>
          <legend>{t.settings.theme}</legend>
          <div className="segmented">
            {THEMES.map((theme) => (
              <button
                key={theme}
                aria-pressed={settings.theme === theme}
                className={settings.theme === theme ? 'is-on' : ''}
                onClick={() => void update({ theme })}
              >
                {t.settings.themes[theme]}
              </button>
            ))}
          </div>
        </fieldset>
        <fieldset>
          <legend>{t.settings.switcher}</legend>
          <div className="segmented">
            {SWITCHERS.map((s) => (
              <button
                key={s}
                aria-pressed={settings.switcher === s}
                className={settings.switcher === s ? 'is-on' : ''}
                onClick={() => void update({ switcher: s })}
              >
                {t.settings.switchers[s]}
              </button>
            ))}
          </div>
        </fieldset>
        <fieldset>
          <legend>{t.settings.autoArchive}</legend>
          <label className="settings__days">
            <input
              className="input"
              type="number"
              min={1}
              max={365}
              value={days}
              aria-label={t.settings.autoArchive}
              onChange={(e) => setDays(e.target.value)}
              onBlur={saveDays}
              onKeyDown={(e) => e.key === 'Enter' && saveDays()}
            />
            {t.settings.days}
          </label>
        </fieldset>
        <DefaultDueField />
        <HotkeyField />
        <fieldset>
          <legend>{t.settings.widgetMode}</legend>
          <div className="segmented">
            {WIDGET_MODES.map((mode) => (
              <button
                key={mode}
                aria-pressed={settings.widgetMode === mode}
                className={settings.widgetMode === mode ? 'is-on' : ''}
                onClick={() => void update({ widgetMode: mode })}
              >
                {t.widget.modes[mode]}
              </button>
            ))}
          </div>
        </fieldset>
        <fieldset>
          <legend>{t.settings.priorities}</legend>
          <div className="settings__prios">
            {PRIORITIES.map((p) => {
              const on = settings.visiblePriorities.includes(p);
              return (
                <label key={p} className="settings__check">
                  <input
                    type="checkbox"
                    checked={on}
                    onChange={() =>
                      void update({
                        visiblePriorities: on
                          ? settings.visiblePriorities.filter((x) => x !== p)
                          : [...settings.visiblePriorities, p],
                      })
                    }
                  />
                  <span className={`prio prio--${p}`}>{t.priority[p]}</span>
                </label>
              );
            })}
          </div>
        </fieldset>
        <SortField />
        <UpdatesField />
        <AppField />
      </div>
    </Popover>
  );
}

/**
 * Due date given to a task created without one: none, or N days after creation at 09:00 (0 = same day).
 * Unticking keeps the number typed, so ticking again brings it back.
 */
function DefaultDueField() {
  const { settings, update } = useSettings();
  const on = settings.defaultDueDays !== null;
  const [days, setDays] = useState(String(settings.defaultDueDays ?? 1));
  useEffect(() => {
    if (settings.defaultDueDays !== null) setDays(String(settings.defaultDueDays));
  }, [settings.defaultDueDays]);

  const parsed = (value: string) => {
    const n = Number(value);
    return value.trim() !== '' && Number.isInteger(n) && n >= 0 && n <= 365 ? n : null;
  };
  const saveDays = () => {
    const n = parsed(days);
    if (n === null) setDays(String(settings.defaultDueDays ?? 1));
    else if (n !== settings.defaultDueDays) void update({ defaultDueDays: n });
  };

  return (
    <fieldset>
      <legend>{t.settings.defaultDue}</legend>
      <div className="settings__due">
        <label className="settings__check">
          <input
            type="checkbox"
            checked={on}
            onChange={(e) => void update({ defaultDueDays: e.target.checked ? (parsed(days) ?? 1) : null })}
          />
          {t.settings.defaultDueOn}
        </label>
        <label className="settings__days">
          <input
            className="input"
            type="number"
            min={0}
            max={365}
            value={days}
            disabled={!on}
            aria-label={t.settings.defaultDueDays}
            onChange={(e) => setDays(e.target.value)}
            onBlur={saveDays}
            onKeyDown={(e) => e.key === 'Enter' && saveDays()}
          />
          {t.settings.defaultDueDays}
        </label>
        <p className="muted settings__hint">{t.settings.defaultDueHint}</p>
      </div>
    </fieldset>
  );
}

/**
 * Sort rules: rule 1 decides first, later ones break ties. Each row: field, direction, ↑, ↓, ×.
 * A field can be used once. The on/off switch is the same setting as the Board's Sort switch.
 */
function SortField() {
  const { settings, update } = useSettings();
  const rules = settings.taskSortRules;
  const save = (next: SortRule[]) => void update({ taskSortRules: next });
  const unused = SORT_FIELDS.filter((f) => !rules.some((r) => r.field === f));
  const swap = (i: number, j: number) => {
    const next = [...rules];
    [next[i], next[j]] = [next[j]!, next[i]!];
    save(next);
  };
  const replace = (i: number, rule: SortRule) => save(rules.map((r, k) => (k === i ? rule : r)));

  return (
    <fieldset>
      <legend>{t.sort.title}</legend>
      <div className="settings__sort">
        <label className="settings__check">
          <input
            type="checkbox"
            checked={settings.taskSortEnabled && rules.length > 0}
            disabled={rules.length === 0}
            onChange={(e) => void update({ taskSortEnabled: e.target.checked })}
          />
          {t.sort.enabled}
        </label>
        {rules.length > 0 && (
          <ol className="sort-rules">
            {rules.map((rule, i) => (
              <li key={rule.field} className="sort-rule" aria-label={t.sort.rule(i + 1)}>
                <select
                  className="input input--sm"
                  aria-label={`${t.sort.rule(i + 1)}: ${t.sort.field}`}
                  value={rule.field}
                  onChange={(e) => replace(i, { ...rule, field: e.target.value as SortField })}
                >
                  {[rule.field, ...unused].map((f) => (
                    <option key={f} value={f}>
                      {t.sort.fields[f]}
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  className="btn btn--sm sort-rule__dir"
                  title={t.sort.directions[rule.field][rule.direction === 'asc' ? 'desc' : 'asc']}
                  onClick={() => replace(i, { ...rule, direction: rule.direction === 'asc' ? 'desc' : 'asc' })}
                >
                  {t.sort.directions[rule.field][rule.direction]}
                </button>
                <button
                  type="button"
                  className="icon-btn icon-btn--sm"
                  aria-label={`${t.sort.up} (${i + 1})`}
                  disabled={i === 0}
                  onClick={() => swap(i, i - 1)}
                >
                  ↑
                </button>
                <button
                  type="button"
                  className="icon-btn icon-btn--sm"
                  aria-label={`${t.sort.down} (${i + 1})`}
                  disabled={i === rules.length - 1}
                  onClick={() => swap(i, i + 1)}
                >
                  ↓
                </button>
                <button
                  type="button"
                  className="icon-btn icon-btn--sm"
                  aria-label={`${t.sort.remove} (${i + 1})`}
                  onClick={() => save(rules.filter((_, k) => k !== i))}
                >
                  ×
                </button>
              </li>
            ))}
          </ol>
        )}
        <div className="settings__sort-actions">
          <button
            type="button"
            className="btn btn--sm"
            disabled={unused.length === 0}
            onClick={() => {
              const field = unused[0]!;
              const next = [...rules, { field, direction: 'asc' as const }];
              // The first rule switches sorting on: that is why you add one.
              void update(rules.length === 0 ? { taskSortRules: next, taskSortEnabled: true } : { taskSortRules: next });
            }}
          >
            {t.sort.addRule}
          </button>
          <label className="settings__check">
            <input
              type="checkbox"
              checked={settings.taskSortDone}
              onChange={(e) => void update({ taskSortDone: e.target.checked })}
            />
            {t.sort.sortDone}
          </label>
        </div>
        <p className="muted settings__hint">{t.sort.help}</p>
      </div>
    </fieldset>
  );
}

const IS_WINDOWS = navigator.userAgent.includes('Windows');

/**
 * The tray's options (widget on/off, start at login, Quit), also here because some Linux desktops
 * have no tray. Loaded fresh each time Settings opens, so changes made from the tray show up.
 */
function AppField() {
  const { shell } = useSettings();
  const [widgetOn, setWidgetOn] = useState<boolean | null>(null);
  const [autoStart, setAutoStart] = useState<AutoStartStatus | null>(null);

  useEffect(() => {
    let alive = true;
    shell.getSettings().then((s) => alive && setWidgetOn(s.widgetEnabled), () => {});
    shell.getAutoStart().then((s) => alive && setAutoStart(s), () => {});
    return () => {
      alive = false;
    };
  }, [shell]);

  const startLabel = IS_WINDOWS ? t.settings.startWithWindows : t.settings.startAtLogin;
  return (
    <fieldset>
      <legend>{t.settings.app}</legend>
      <div className="settings__app">
        <label className="settings__check">
          <input
            type="checkbox"
            checked={widgetOn ?? false}
            disabled={widgetOn === null}
            onChange={() => void shell.toggleWidget().then(setWidgetOn, () => {})}
          />
          {t.settings.showWidget}
        </label>
        <label className="settings__check">
          <input
            type="checkbox"
            checked={autoStart?.enabled ?? false}
            disabled={!autoStart?.available}
            onChange={() =>
              autoStart && void shell.setAutoStart(!autoStart.enabled).then(setAutoStart, () => {})
            }
          />
          {autoStart && !autoStart.available ? `${startLabel} ${t.settings.installedOnly}` : startLabel}
        </label>
        <div className="settings__quit">
          <button className="btn btn--sm" onClick={() => void shell.quit()}>
            {t.settings.quit}
          </button>
          <span className="muted">{t.settings.quitHint}</span>
        </div>
      </div>
    </fieldset>
  );
}

/** Current version, update state, "Check now" and, once a new version is downloaded, "Restart to update". */
function UpdatesField() {
  const { updates } = useSettings();
  const [status, setStatus] = useState<UpdateStatus | null>(null);

  // Poll while the popover is open so download progress shows up.
  useEffect(() => {
    let alive = true;
    const load = () => updates.getUpdateStatus().then((s) => alive && setStatus(s), () => {});
    void load();
    const timer = setInterval(load, 1000);
    return () => {
      alive = false;
      clearInterval(timer);
    };
  }, [updates]);

  if (!status) return null;
  const text =
    status.state === 'disabled'
      ? t.settings.updateDisabled
      : status.state === 'checking'
        ? t.settings.updateChecking
        : status.state === 'up-to-date'
          ? t.settings.updateUpToDate
          : status.state === 'downloading'
            ? t.settings.updateDownloading(status.availableVersion ?? '', status.percent ?? 0)
            : status.state === 'ready'
              ? t.settings.updateReady(status.availableVersion ?? '')
              : status.state === 'error'
                ? t.settings.updateError
                : t.settings.updateIdle;
  return (
    <fieldset>
      <legend>{t.settings.updates}</legend>
      <div className="settings__updates">
        <span className="muted">
          {status.currentVersion && t.settings.version(status.currentVersion)}
          {text && ` · ${text}`}
        </span>
        {status.state === 'ready' ? (
          <button className="btn btn--primary btn--sm" onClick={() => void updates.installUpdate()}>
            {t.settings.restartToUpdate}
          </button>
        ) : (
          status.state !== 'disabled' && (
            <button
              className="btn btn--sm"
              disabled={status.state === 'checking' || status.state === 'downloading'}
              onClick={() => void updates.checkForUpdates().then(setStatus, () => {})}
            >
              {t.settings.checkNow}
            </button>
          )
        )}
      </div>
    </fieldset>
  );
}

const MODIFIER_CODES = /^(Control|Alt|Shift|Meta|OS)(Left|Right)?$/;

/** Shows the global hotkey; "Change" records the next key combo and registers it in main. */
function HotkeyField() {
  const { settings, setHotkey, pauseHotkey } = useSettings();
  const [recording, setRecording] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // While recording, the current hotkey is unregistered so pressing it is recorded instead of
  // hiding the window. Resumed when recording ends for any reason (save, Escape, blur, unmount).
  useEffect(() => {
    if (!recording) return;
    void pauseHotkey(true);
    return () => void pauseHotkey(false);
  }, [recording, pauseHotkey]);

  const save = async (accelerator: string) => {
    setRecording(false);
    try {
      await setHotkey(accelerator);
      setError(null);
    } catch (e) {
      setError((e as Error).message);
    }
  };

  return (
    <fieldset>
      <legend>{t.settings.hotkey}</legend>
      <div className="settings__hotkey">
        <button
          className={`btn btn--sm settings__keys${recording ? ' is-recording' : ''}`}
          aria-label={recording ? t.settings.hotkeyRecording : `${t.settings.hotkey}: ${formatAccelerator(settings.hotkey)}. ${t.settings.hotkeyChange}`}
          onClick={() => {
            setError(null);
            setRecording(true);
          }}
          onBlur={() => setRecording(false)}
          onKeyDown={(e) => {
            if (!recording) return;
            e.preventDefault();
            e.stopPropagation();
            if (e.key === 'Escape') {
              setRecording(false);
              return;
            }
            if (MODIFIER_CODES.test(e.code)) return;
            const accelerator = acceleratorFromEvent(e.nativeEvent);
            if (accelerator) void save(accelerator);
            else setError(t.settings.hotkeyNeedsModifier);
          }}
        >
          {recording ? t.settings.hotkeyRecording : <kbd>{formatAccelerator(settings.hotkey)}</kbd>}
        </button>
        {settings.hotkey !== DEFAULT_HOTKEY && !recording && (
          <button className="btn btn--ghost btn--sm" onClick={() => void save(DEFAULT_HOTKEY)}>
            {t.settings.hotkeyReset}
          </button>
        )}
      </div>
      {error && (
        <p className="settings__error" role="alert">
          {error}
        </p>
      )}
    </fieldset>
  );
}
