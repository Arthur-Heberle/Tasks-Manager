import { CategoryService } from './domains/categories/service.js';
import type { CategoryRepository } from './domains/categories/repository.js';
import { NoteService } from './domains/notes/service.js';
import type { NoteRepository } from './domains/notes/repository.js';
import { ReminderService } from './domains/reminders/service.js';
import type { ReminderRepository } from './domains/reminders/repository.js';
import { TaskService } from './domains/tasks/service.js';
import type { TaskRepository } from './domains/tasks/repository.js';
import type { Runtime } from './shared/runtime.js';

export interface Repositories {
  tasks: TaskRepository;
  categories: CategoryRepository;
  notes: NoteRepository;
  reminders: ReminderRepository;
}

export interface Services {
  tasks: TaskService;
  categories: CategoryService;
  notes: NoteService;
  reminders: ReminderService;
}

export function buildServices(repos: Repositories, rt: Runtime): Services {
  return {
    tasks: new TaskService(repos.tasks, repos.categories, rt),
    categories: new CategoryService(repos.categories, repos.tasks, rt),
    notes: new NoteService(repos.notes, repos.tasks, rt),
    reminders: new ReminderService(repos.reminders, repos.tasks, rt),
  };
}
