import { useEffect, useState } from 'react';
import { SWITCHERS, THEMES, type Priority } from '../../shared/api.js';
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
      </div>
    </Popover>
  );
}
