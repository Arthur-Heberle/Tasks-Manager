import { SORT_FIELDS, type SortField, type SortRule } from '@taskboard/core/sort';
import { useEffect, useId, useState, type ReactNode } from 'react';
import {
  SWITCHERS,
  THEMES,
  WIDGET_MODES,
  type AutoStartStatus,
  type McpCommand,
  type Priority,
  type UpdateStatus,
} from '../../shared/api.js';
import { DEFAULT_HOTKEY, formatAccelerator } from '../../shared/hotkey.js';
import { Modal } from '../views/shared/Dialog.js';
import { Switch } from '../views/shared/Switch.js';
import { acceleratorFromEvent } from './hotkey.js';
import { useSettings } from './settings.js';
import { t } from './strings.js';
import { useToast } from './toast.js';

const PRIORITIES: Priority[] = ['high', 'med', 'low'];

export const SETTINGS_SECTIONS = ['appearance', 'tasks', 'sorting', 'widget', 'system', 'mcp', 'updates'] as const;
export type SettingsSection = (typeof SETTINGS_SECTIONS)[number];

const SECTION_CONTENT: Record<SettingsSection, () => ReactNode> = {
  appearance: () => <AppearanceSection />,
  tasks: () => <TasksSection />,
  sorting: () => <SortField />,
  widget: () => <WidgetSection />,
  system: () => <SystemSection />,
  mcp: () => <McpField />,
  updates: () => <UpdatesField />,
};

/**
 * Settings: a dialog with the sections on the left and the chosen one on the right. Only that section
 * is mounted, so e.g. the update status is polled only while Updates is shown.
 */
export function SettingsDialog({ onClose }: { onClose: () => void }) {
  const [section, setSection] = useState<SettingsSection>('appearance');
  return (
    <Modal title={t.settings.title} onClose={onClose} width={680}>
      <div className="settings">
        <nav className="settings__nav" aria-label={t.settings.sectionsLabel}>
          {SETTINGS_SECTIONS.map((s) => (
            <button
              key={s}
              type="button"
              className="settings__nav-item"
              aria-current={s === section ? 'page' : undefined}
              onClick={() => setSection(s)}
            >
              {t.settings.sections[s]}
            </button>
          ))}
        </nav>
        <section className="settings__pane" aria-label={t.settings.sections[section]}>
          <h3 className="settings__heading">{t.settings.sections[section]}</h3>
          {SECTION_CONTENT[section]()}
        </section>
      </div>
    </Modal>
  );
}

/** One setting: its name (and an optional hint) above the control. */
function Field({ label, hint, children }: { label: string; hint?: ReactNode; children: ReactNode }) {
  const id = useId();
  return (
    <div className="settings__field" role="group" aria-labelledby={id}>
      <div className="settings__label" id={id}>
        {label}
      </div>
      {children}
      {hint && <p className="muted settings__hint">{hint}</p>}
    </div>
  );
}

function Segmented<T extends string>({
  options,
  value,
  labels,
  onChange,
}: {
  options: readonly T[];
  value: T;
  labels: Record<T, string>;
  onChange: (value: T) => void;
}) {
  return (
    <div className="segmented">
      {options.map((o) => (
        <button key={o} aria-pressed={value === o} className={value === o ? 'is-on' : ''} onClick={() => onChange(o)}>
          {labels[o]}
        </button>
      ))}
    </div>
  );
}

function AppearanceSection() {
  const { settings, update } = useSettings();
  return (
    <>
      <Field label={t.settings.theme}>
        <Segmented options={THEMES} value={settings.theme} labels={t.settings.themes} onChange={(theme) => void update({ theme })} />
      </Field>
      <Field label={t.settings.switcher}>
        <Segmented
          options={SWITCHERS}
          value={settings.switcher}
          labels={t.settings.switchers}
          onChange={(switcher) => void update({ switcher })}
        />
      </Field>
      <Field label={t.settings.priorities}>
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
      </Field>
    </>
  );
}

function TasksSection() {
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
    <>
      <DefaultDueField />
      <Field label={t.settings.autoArchive}>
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
      </Field>
    </>
  );
}

/**
 * Due date given to a task created without one: none, or N days after creation at 09:00 (0 = same day).
 * Turning it off keeps the number typed, so turning it on again brings it back.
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
    <Field label={t.settings.defaultDue} hint={t.settings.defaultDueHint}>
      <Switch checked={on} onChange={(next) => void update({ defaultDueDays: next ? (parsed(days) ?? 1) : null })}>
        {t.settings.defaultDueOn}
      </Switch>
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
    </Field>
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
    <Field label={t.sort.title} hint={t.sort.help}>
      <Switch
        checked={settings.taskSortEnabled && rules.length > 0}
        disabled={rules.length === 0}
        onChange={(next) => void update({ taskSortEnabled: next })}
      >
        {t.sort.enabled}
      </Switch>
      {rules.length > 0 && (
        <ol className="sort-rules">
          {rules.map((rule, i) => (
            <li key={rule.field} className="sort-rule" aria-label={t.sort.rule(i + 1)}>
              <span className="sort-rule__n" aria-hidden="true">
                {i + 1}
              </span>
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
        <Switch checked={settings.taskSortDone} onChange={(next) => void update({ taskSortDone: next })}>
          {t.sort.sortDone}
        </Switch>
      </div>
    </Field>
  );
}

const IS_WINDOWS = navigator.userAgent.includes('Windows');

/**
 * Widget on/off (also in the tray, here for desktops without one) and how it is shown.
 * Its state is loaded fresh each time, so a change made from the tray shows up.
 */
function WidgetSection() {
  const { settings, update, shell } = useSettings();
  const [widgetOn, setWidgetOn] = useState<boolean | null>(null);
  useEffect(() => {
    let alive = true;
    shell.getSettings().then((s) => alive && setWidgetOn(s.widgetEnabled), () => {});
    return () => {
      alive = false;
    };
  }, [shell]);

  return (
    <>
      <Switch
        checked={widgetOn ?? false}
        disabled={widgetOn === null}
        onChange={() => void shell.toggleWidget().then(setWidgetOn, () => {})}
      >
        {t.settings.showWidget}
      </Switch>
      <Field label={t.settings.widgetPlacement}>
        <Segmented
          options={WIDGET_MODES}
          value={settings.widgetMode}
          labels={t.widget.modes}
          onChange={(widgetMode) => void update({ widgetMode })}
        />
      </Field>
    </>
  );
}

/** Global hotkey, start at login and Quit (the last two mirror the tray, for desktops without one). */
function SystemSection() {
  const { shell } = useSettings();
  const [autoStart, setAutoStart] = useState<AutoStartStatus | null>(null);
  useEffect(() => {
    let alive = true;
    shell.getAutoStart().then((s) => alive && setAutoStart(s), () => {});
    return () => {
      alive = false;
    };
  }, [shell]);

  const startLabel = IS_WINDOWS ? t.settings.startWithWindows : t.settings.startAtLogin;
  return (
    <>
      <HotkeyField />
      <Field label={t.settings.startup}>
        <Switch
          checked={autoStart?.enabled ?? false}
          disabled={!autoStart?.available}
          onChange={(next) => autoStart && void shell.setAutoStart(next).then(setAutoStart, () => {})}
        >
          {autoStart && !autoStart.available ? `${startLabel} ${t.settings.installedOnly}` : startLabel}
        </Switch>
      </Field>
      <Field label={t.settings.quitTitle} hint={t.settings.quitHint}>
        <div>
          <button className="btn btn--sm" onClick={() => void shell.quit()}>
            {t.settings.quit}
          </button>
        </div>
      </Field>
    </>
  );
}

/** The `claude mcp add` command for this installed app, ready to copy. */
function McpField() {
  const { shell } = useSettings();
  const showToast = useToast();
  const [mcp, setMcp] = useState<McpCommand | null>(null);
  useEffect(() => {
    let alive = true;
    shell.getMcpCommand().then((m) => alive && setMcp(m), () => {});
    return () => {
      alive = false;
    };
  }, [shell]);

  if (!mcp) return null;
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(mcp.command);
      showToast({ message: t.settings.mcpCopied });
    } catch {
      showToast({ message: t.settings.mcpCopyFailed, tone: 'error' });
    }
  };
  return (
    <>
      <Field label={t.settings.mcpCommand} hint={mcp.state === 'ready' ? t.settings.mcpHint : undefined}>
        {mcp.state === 'ready' ? (
          <div className="settings__command">
            <code>{mcp.command}</code>
            <button className="btn btn--sm" onClick={() => void copy()}>
              {t.settings.mcpCopy}
            </button>
          </div>
        ) : (
          <p className="muted settings__hint">{mcp.state === 'appimage' ? t.settings.mcpAppImage : t.settings.mcpDev}</p>
        )}
      </Field>
      <p className="muted settings__hint">{t.settings.mcpOtherAgents}</p>
    </>
  );
}

/** Current version, update state, "Check now" and, once a new version is downloaded, "Restart to update". */
function UpdatesField() {
  const { updates } = useSettings();
  const [status, setStatus] = useState<UpdateStatus | null>(null);

  // Poll while this section is shown so download progress shows up.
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
    <Field label={t.settings.updates}>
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
    </Field>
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
    <Field label={t.settings.hotkey}>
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
            // Also keeps Escape from closing the dialog.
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
    </Field>
  );
}
