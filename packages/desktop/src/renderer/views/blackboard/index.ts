import { t } from '../../app/strings.js';
import type { ViewDefinition } from '../types.js';
import { BlackboardView } from './BlackboardView.js';

export const blackboardView: ViewDefinition = {
  id: 'blackboard',
  name: t.views.blackboard,
  icon: 'blackboard',
  component: BlackboardView,
};
