import { randomUUID } from 'node:crypto';
import { immediateTransactor } from '../shared/runtime.js';
import { buildServices } from '../services.js';
import { createMemoryRepositories } from '../testing/memory.js';
import { boardLayoutSuite, pureReminderSuite, serviceSuite } from '../testing/service-suite.js';

const make = (now: () => Date) =>
  buildServices(createMemoryRepositories(), { now, newId: randomUUID, tx: immediateTransactor });

serviceSuite('in-memory', make);
boardLayoutSuite('in-memory', make);

pureReminderSuite();
