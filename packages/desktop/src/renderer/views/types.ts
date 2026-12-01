import type { ComponentType } from 'react';
import type { IconName } from './shared/Icon.js';

/** A dashboard. Views use only `useTaskData()` and the shared building blocks. */
export interface ViewDefinition {
  /** Stable id, saved as the last open view. */
  id: string;
  name: string;
  icon: IconName;
  component: ComponentType;
}
