import { useEffect, useState } from 'react';
import type { Snapshot } from '../../shared/api.js';

/** Placeholder until the views framework lands: proves the renderer ↔ main ↔ core round trip. */
export function App() {
  const [snapshot, setSnapshot] = useState<Snapshot | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const load = () => window.api.data.snapshot().then(setSnapshot, (e: Error) => setError(e.message));
    load();
    return window.api.onDataChanged(load);
  }, []);

  if (error) return <p>Error: {error}</p>;
  if (!snapshot) return <p>Loading…</p>;
  return (
    <main style={{ fontFamily: 'system-ui', padding: 24 }}>
      <h1>TaskBoard</h1>
      <p>
        {snapshot.tasks.length} tasks · {snapshot.archived.length} archived · {snapshot.categories.length} categories
      </p>
      <ul>
        {snapshot.tasks.map((t) => (
          <li key={t.id}>
            [{t.status}] {t.title}
          </li>
        ))}
      </ul>
    </main>
  );
}
