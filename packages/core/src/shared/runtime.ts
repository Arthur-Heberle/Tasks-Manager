import { randomUUID } from 'node:crypto';

/** Runs `fn` atomically. SQLite wraps it in a transaction; the in-memory version just calls it. */
export interface Transactor {
  run<T>(fn: () => T): T;
}

/** Injected into services so tests can use fixed clocks and ids. */
export interface Runtime {
  now: () => Date;
  newId: () => string;
  tx: Transactor;
}

export const immediateTransactor: Transactor = { run: (fn) => fn() };

export function defaultRuntime(tx: Transactor): Runtime {
  return { now: () => new Date(), newId: () => randomUUID(), tx };
}
