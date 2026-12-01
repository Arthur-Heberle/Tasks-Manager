import { t } from '../../app/strings.js';
import type { ViewDefinition } from '../types.js';
import { RoadmapView } from './RoadmapView.js';

export const roadmapView: ViewDefinition = { id: 'roadmap', name: t.views.roadmap, icon: 'roadmap', component: RoadmapView };
