import { randomUUID } from 'node:crypto';
import { immediateTransactor } from '../shared/runtime.js';
import { buildServices } from '../services.js';
import { createMemoryRepositories } from '../testing/memory.js';
import { pureReminderSuite, serviceSuite } from '../testing/service-suite.js';

serviceSuite('in-memory', (now) =>
  buildServices(createMemoryRepositories(), { now, newId: randomUUID, tx: immediateTransactor }),
);

pureReminderSuite();
