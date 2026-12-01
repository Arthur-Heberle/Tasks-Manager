import type { Task } from '../../../shared/api.js';

/** A due date picked in the UI is saved as 09:00 local time on that day. */
export const DUE_HOUR = 9;

const pad = (n: number) => String(n).padStart(2, '0');

/** `yyyy-mm-dd` (from `<input type="date">`) → ISO at 09:00 local. Empty → null. */
export function dueFromDateInput(value: string): string | null {
  if (!value) return null;
  const [y, m, d] = value.split('-').map(Number) as [number, number, number];
  return new Date(y, m - 1, d, DUE_HOUR, 0, 0, 0).toISOString();
}

/** ISO → local `yyyy-mm-dd` for `<input type="date">`. */
export function dateInputFromIso(iso: string | null): string {
  if (!iso) return '';
  const d = new Date(iso);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

/** `yyyy-mm-ddThh:mm` (from `<input type="datetime-local">`, local time) → ISO. Empty → null. */
export function isoFromDateTimeInput(value: string): string | null {
  if (!value) return null;
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? null : d.toISOString();
}

/** ISO → local `yyyy-mm-ddThh:mm`. */
export function dateTimeInputFromIso(iso: string | null): string {
  if (!iso) return '';
  const d = new Date(iso);
  return `${dateInputFromIso(iso)}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function startOfDay(d: Date): number {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
}

/** Calendar-day difference (local) from `now` to `iso`. */
export function dayDiff(iso: string, now: Date = new Date()): number {
  return Math.round((startOfDay(new Date(iso)) - startOfDay(now)) / 86_400_000);
}

/** Short relative label: Today, Tomorrow, Yesterday, a weekday within the next 6 days, else "Dec 5". */
export function formatDay(iso: string, now: Date = new Date()): string {
  const diff = dayDiff(iso, now);
  if (diff === 0) return 'Today';
  if (diff === 1) return 'Tomorrow';
  if (diff === -1) return 'Yesterday';
  const d = new Date(iso);
  if (diff > 1 && diff < 7) return d.toLocaleDateString('en', { weekday: 'short' });
  const sameYear = d.getFullYear() === now.getFullYear();
  return d.toLocaleDateString('en', { month: 'short', day: 'numeric', ...(sameYear ? {} : { year: 'numeric' }) });
}

/** "Dec 5, 14:30" style label for timestamps (notes, archive). */
export function formatStamp(iso: string, now: Date = new Date()): string {
  const d = new Date(iso);
  const time = d.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
  return `${formatDay(iso, now)}, ${time}`;
}

/** Overdue = has a due time in the past and is not done. */
export function isOverdue(task: Pick<Task, 'dueAt' | 'status'>, now: Date = new Date()): boolean {
  return task.status !== 'done' && task.dueAt !== null && Date.parse(task.dueAt) < now.getTime();
}
