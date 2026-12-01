import type { Milestone } from './model.js';

export interface MilestoneRepository {
  get(id: string): Milestone | null;
  /** Ordered by date. */
  list(): Milestone[];
  insert(milestone: Milestone): void;
  update(milestone: Milestone): void;
  /** Also unlinks its tasks (`tasks.milestone_id` becomes null); the tasks stay. */
  delete(id: string): void;
  reassignCategory(fromCategoryId: string, toCategoryId: string): void;
}
