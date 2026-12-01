import { ConflictError, NotFoundError, ValidationError } from '../../shared/errors.js';
import type { Runtime } from '../../shared/runtime.js';
import type { MilestoneRepository } from '../milestones/repository.js';
import type { TaskRepository } from '../tasks/repository.js';
import {
  ABBREVIATION_MAX_LENGTH,
  defaultAbbreviation,
  type Category,
  type CreateCategoryInput,
  type UpdateCategoryPatch,
} from './model.js';
import type { CategoryRepository } from './repository.js';

const HEX_COLOR = /^#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/;

export class CategoryService {
  constructor(
    private readonly categories: CategoryRepository,
    private readonly tasks: TaskRepository,
    private readonly milestones: MilestoneRepository,
    private readonly rt: Runtime,
  ) {}

  create(input: CreateCategoryInput): Category {
    const name = this.validName(input.name);
    const color = this.validColor(input.color);
    const abbreviation =
      input.abbreviation === undefined ? defaultAbbreviation(name) : this.validAbbreviation(input.abbreviation);
    return this.rt.tx.run(() => {
      this.assertUniqueName(name);
      const category: Category = { id: this.rt.newId(), name, color, abbreviation, isDefault: false };
      this.categories.insert(category);
      return category;
    });
  }

  get(id: string): Category | null {
    return this.categories.get(id);
  }

  update(id: string, patch: UpdateCategoryPatch): Category {
    return this.rt.tx.run(() => {
      const next: Category = { ...this.require(id) };
      if (patch.name !== undefined) {
        next.name = this.validName(patch.name);
        this.assertUniqueName(next.name, id);
      }
      if (patch.color !== undefined) next.color = this.validColor(patch.color);
      if (patch.abbreviation !== undefined) next.abbreviation = this.validAbbreviation(patch.abbreviation);
      this.categories.update(next);
      return next;
    });
  }

  /** Moves the category's tasks and milestones to the default category, then deletes it. Fails for the default. */
  delete(id: string): void {
    this.rt.tx.run(() => {
      const category = this.require(id);
      if (category.isDefault) {
        throw new ValidationError('The default category cannot be deleted');
      }
      const fallback = this.getDefault().id;
      this.tasks.reassignCategory(id, fallback);
      this.milestones.reassignCategory(id, fallback);
      this.categories.delete(id);
    });
  }

  getDefault(): Category {
    const category = this.categories.getDefault();
    if (!category) throw new NotFoundError('Category', 'default');
    return category;
  }

  /** Default category first, then by name (case-insensitive). */
  list(): Category[] {
    return [...this.categories.list()].sort((a, b) => {
      if (a.isDefault !== b.isDefault) return a.isDefault ? -1 : 1;
      return a.name.localeCompare(b.name, undefined, { sensitivity: 'base' });
    });
  }

  /** Case-insensitive lookup by name. */
  findByName(name: string): Category | null {
    const key = name.trim().toLocaleLowerCase();
    return this.categories.list().find((c) => c.name.toLocaleLowerCase() === key) ?? null;
  }

  private require(id: string): Category {
    const category = this.categories.get(id);
    if (!category) throw new NotFoundError('Category', id);
    return category;
  }

  private validName(name: string): string {
    const trimmed = typeof name === 'string' ? name.trim() : '';
    if (!trimmed) throw new ValidationError('Category name is required');
    return trimmed;
  }

  private validColor(color: string): string {
    if (typeof color !== 'string' || !HEX_COLOR.test(color)) {
      throw new ValidationError(`Color must be a hex color like #3B82F6, got: ${String(color)}`);
    }
    return color.toUpperCase();
  }

  private validAbbreviation(abbreviation: string): string {
    const trimmed = typeof abbreviation === 'string' ? abbreviation.trim().toLocaleLowerCase() : '';
    const length = Array.from(trimmed).length;
    if (length < 1 || length > ABBREVIATION_MAX_LENGTH || /\s/.test(trimmed)) {
      throw new ValidationError(
        `Abbreviation must be 1–${ABBREVIATION_MAX_LENGTH} characters without spaces, got: ${String(abbreviation)}`,
      );
    }
    return trimmed;
  }

  private assertUniqueName(name: string, exceptId?: string): void {
    const existing = this.findByName(name);
    if (existing && existing.id !== exceptId) {
      throw new ConflictError(`A category named "${existing.name}" already exists`);
    }
  }
}
