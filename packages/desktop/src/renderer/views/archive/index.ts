import { t } from '../../app/strings.js';
import type { ViewDefinition } from '../types.js';
import { ArchiveView } from './ArchiveView.js';

export const archiveView: ViewDefinition = { id: 'archive', name: t.views.archive, icon: 'archive', component: ArchiveView };
