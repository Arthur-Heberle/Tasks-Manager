import { BoardLayoutService } from './domains/boardLayout/service.js';
import type { BoardLayoutRepository } from './domains/boardLayout/repository.js';
import { CategoryService } from './domains/categories/service.js';
import type { CategoryRepository } from './domains/categories/repository.js';
import { MilestoneService } from './domains/milestones/service.js';
import type { MilestoneRepository } from './domains/milestones/repository.js';
import { NoteService } from './domains/notes/service.js';
import type { NoteRepository } from './domains/notes/repository.js';
import { ReminderService } from './domains/reminders/service.js';
import type { ReminderRepository } from './domains/reminders/repository.js';
import { SubtaskService } from './domains/subtasks/service.js';
import type { SubtaskRepository } from './domains/subtasks/repository.js';
import { TaskService } from './domains/tasks/service.js';
import type { TaskRepository } from './domains/tasks/repository.js';
import type { Runtime } from './shared/runtime.js';

export interface Repositories {
  tasks: TaskRepository;
  categories: CategoryRepository;
  notes: NoteRepository;
  reminders: ReminderRepository;
  subtasks: SubtaskRepository;
  milestones: MilestoneRepository;
  boardLayout: BoardLayoutRepository;
}

export interface Services {
  tasks: TaskService;
  categories: CategoryService;
  notes: NoteService;
  reminders: ReminderService;
  subtasks: SubtaskService;
  milestones: MilestoneService;
  boardLayout: BoardLayoutService;
}

export function buildServices(repos: Repositories, rt: Runtime): Services {
  const tasks = new TaskService(repos.tasks, repos.categories, repos.milestones, rt);
  return {
    tasks,
    categories: new CategoryService(repos.categories, repos.tasks, repos.milestones, rt),
    notes: new NoteService(repos.notes, repos.tasks, rt),
    reminders: new ReminderService(repos.reminders, repos.tasks, rt),
    subtasks: new SubtaskService(repos.subtasks, repos.tasks, tasks, rt),
    milestones: new MilestoneService(repos.milestones, repos.categories, rt),
    boardLayout: new BoardLayoutService(repos.boardLayout, repos.tasks, repos.milestones, tasks, rt),
  };
}
