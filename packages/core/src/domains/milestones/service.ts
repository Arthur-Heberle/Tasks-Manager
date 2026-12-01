import { normalizeIso } from '../../shared/dates.js';
import { NotFoundError, ValidationError } from '../../shared/errors.js';
import type { Runtime } from '../../shared/runtime.js';
import type { CategoryRepository } from '../categories/repository.js';
import type { CreateMilestoneInput, Milestone, UpdateMilestonePatch } from './model.js';
import type { MilestoneRepository } from './repository.js';

export class MilestoneService {
  constructor(
    private readonly milestones: MilestoneRepository,
    private readonly categories: CategoryRepository,
    private readonly rt: Runtime,
  ) {}

  create(input: CreateMilestoneInput): Milestone {
    const title = this.validTitle(input.title);
    const date = normalizeIso(input.date, 'date');
    return this.rt.tx.run(() => {
      const now = this.stamp();
      const milestone: Milestone = {
        id: this.rt.newId(),
        title,
        description: emptyToNull(input.description),
        date,
        categoryId: this.resolveCategoryId(input.categoryId),
        createdAt: now,
        updatedAt: now,
      };
      this.milestones.insert(milestone);
      return milestone;
    });
  }

  get(id: string): Milestone | null {
    return this.milestones.get(id);
  }

  /** Ordered by date. */
  list(): Milestone[] {
    return this.milestones.list();
  }

  /** Moving a milestone does not move its tasks. */
  update(id: string, patch: UpdateMilestonePatch): Milestone {
    return this.rt.tx.run(() => {
      const next: Milestone = { ...this.require(id) };
      if (patch.title !== undefined) next.title = this.validTitle(patch.title);
      if (patch.date !== undefined) next.date = normalizeIso(patch.date, 'date');
      if (patch.description !== undefined) next.description = emptyToNull(patch.description);
      if (patch.categoryId !== undefined) next.categoryId = this.resolveCategoryId(patch.categoryId);
      next.updatedAt = this.stamp();
      this.milestones.update(next);
      return next;
    });
  }

  /** Deletes the milestone and unlinks its tasks (they stay). */
  delete(id: string): void {
    this.rt.tx.run(() => {
      this.require(id);
      this.milestones.delete(id);
    });
  }

  private require(id: string): Milestone {
    const milestone = this.milestones.get(id);
    if (!milestone) throw new NotFoundError('Milestone', id);
    return milestone;
  }

  private resolveCategoryId(categoryId: string | undefined): string {
    if (categoryId === undefined) {
      const fallback = this.categories.getDefault();
      if (!fallback) throw new NotFoundError('Category', 'default');
      return fallback.id;
    }
    if (!this.categories.get(categoryId)) throw new NotFoundError('Category', categoryId);
    return categoryId;
  }

  private validTitle(title: string): string {
    const trimmed = typeof title === 'string' ? title.trim() : '';
    if (!trimmed) throw new ValidationError('Milestone title is required');
    return trimmed;
  }

  private stamp(): string {
    return this.rt.now().toISOString();
  }
}

function emptyToNull(value: string | null | undefined): string | null {
  return value === undefined || value === null || value.trim() === '' ? null : value;
}
