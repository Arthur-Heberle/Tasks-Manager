/** A dated marker on the roadmap (e.g. "Exam week", "v1.0"). Tasks can link to one milestone. */
export interface Milestone {
  id: string;
  title: string;
  /** Markdown. */
  description: string | null;
  /** ISO datetime, normalized to UTC. */
  date: string;
  categoryId: string;
  createdAt: string;
  updatedAt: string;
}

export interface CreateMilestoneInput {
  title: string;
  date: string;
  description?: string | null;
  /** Defaults to the default ("Tasks") category. */
  categoryId?: string;
}

export interface UpdateMilestonePatch {
  title?: string;
  date?: string;
  description?: string | null;
  categoryId?: string;
}
