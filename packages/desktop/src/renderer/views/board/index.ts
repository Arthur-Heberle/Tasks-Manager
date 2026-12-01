import { t } from '../../app/strings.js';
import type { ViewDefinition } from '../types.js';
import { KanbanView } from './KanbanView.js';

export const boardView: ViewDefinition = { id: 'board', name: t.views.board, icon: 'board', component: KanbanView };
