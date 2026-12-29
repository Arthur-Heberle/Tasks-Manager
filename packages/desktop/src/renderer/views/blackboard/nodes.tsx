import { Handle, Position, useConnection, useInternalNode, type Node, type NodeProps } from '@xyflow/react';
import { useEffect, useRef, useState } from 'react';
import type { Milestone, Task } from '../../../shared/api.js';
import { t } from '../../app/strings.js';
import { Icon } from '../shared/Icon.js';
import { TaskCard } from '../shared/TaskCard.js';
import { fullDate } from '../roadmap/timeline.js';
import { useTaskData } from '../useTaskData.js';
import { useViewState } from '../viewState.js';

export type TaskNodeType = Node<{ task: Task }, 'task'>;
export type MilestoneNodeType = Node<{ milestone: Milestone }, 'milestone'>;
export type DraftNodeType = Node<
  { onSave: (title: string) => Promise<boolean>; onCancel: () => void },
  'draft'
>;
export type BoardNode = TaskNodeType | MilestoneNodeType | DraftNodeType;

/** Ctrl / Shift + click selects on the canvas; it must not also open the item. */
export const isSelectClick = (e: { ctrlKey: boolean; metaKey: boolean; shiftKey: boolean }) =>
  e.ctrlKey || e.metaKey || e.shiftKey;

/** The app's own task card, plus the chalk dot that links it to a milestone. */
export function TaskNode({ data: { task }, selected }: NodeProps<TaskNodeType>) {
  const { categoryById, noteCounts, subtaskCounts, actions } = useTaskData();
  const { openTask } = useViewState();
  const selecting = useRef(false);
  return (
    <div className={`bb-task${selected ? ' is-selected' : ''}`} onClickCapture={(e) => (selecting.current = isSelectClick(e))}>
      <TaskCard
        task={task}
        category={categoryById.get(task.categoryId)}
        noteCount={noteCounts[task.id] ?? 0}
        subtaskCount={subtaskCounts[task.id]}
        onToggleDone={(done) => void (done ? actions.completeTask(task.id) : actions.uncompleteTask(task.id))}
        onOpen={() => {
          if (!selecting.current) openTask(task.id);
          selecting.current = false;
        }}
      />
      <Handle type="source" position={Position.Bottom} className="bb-link" title={t.blackboard.link(task.title)} />
    </div>
  );
}

/** A milestone in chalk handwriting. While a link is being drawn the whole thing is the drop target. */
export function MilestoneNode({ data: { milestone }, selected }: NodeProps<MilestoneNodeType>) {
  const { categoryById, tasks, doneMilestones } = useTaskData();
  const done = doneMilestones.has(milestone.id);
  const linking = useConnection((c) => c.inProgress);
  const date = fullDate(new Date(milestone.date), 'en');
  const linked = tasks.filter((x) => x.milestoneId === milestone.id).length;
  return (
    <div
      className={`bb-milestone${done ? ' is-done' : ''}${selected ? ' is-selected' : ''}${linking ? ' is-target' : ''}`}
      style={{ ['--cat' as string]: categoryById.get(milestone.categoryId)?.color ?? 'var(--bb-chalk)' }}
    >
      <button type="button" className="bb-milestone__body" aria-label={t.roadmap.milestoneLabel(milestone.title, date, done)}>
        <span className="bb-milestone__title">
          <Icon name={done ? 'check' : 'diamond'} size={16} />{' '}
          <span className="bb-milestone__name">{milestone.title}</span>
        </span>
        <span className="bb-milestone__meta">
          {date}
          {linked > 0 && ` · ${t.milestone.linkedTasks(linked)}`}
        </span>
      </button>
      <Handle type="target" position={Position.Top} className="bb-target" isConnectableStart={false} />
    </div>
  );
}

/** The blank card of a double-click. Enter (or clicking away with text) saves; Esc or empty cancels. */
export function DraftNode({ id, data }: NodeProps<DraftNodeType>) {
  const [title, setTitle] = useState('');
  const [saving, setSaving] = useState(false);
  const closed = useRef(false);
  const input = useRef<HTMLInputElement>(null);
  // The canvas hides a node until it has measured it, and a hidden input can't take focus.
  const measured = useInternalNode(id)?.measured.width;
  useEffect(() => input.current?.focus(), [measured]);

  const cancel = () => {
    closed.current = true;
    data.onCancel();
  };
  const save = async () => {
    if (closed.current) return;
    if (!title.trim()) return cancel();
    closed.current = true;
    setSaving(true);
    if (await data.onSave(title.trim())) return;
    // Failed (the error toast is showing): keep the text so it can be tried again.
    closed.current = false;
    setSaving(false);
  };
  return (
    <div className="bb-task nodrag">
      <div className="card bb-draft">
        <input
          ref={input}
          className="bb-draft__input"
          aria-label={t.blackboard.draft}
          placeholder={t.blackboard.draftPlaceholder}
          value={title}
          readOnly={saving}
          onChange={(e) => setTitle(e.target.value)}
          onBlur={() => void save()}
          onKeyDown={(e) => {
            e.stopPropagation();
            if (e.key === 'Enter') void save();
            else if (e.key === 'Escape') cancel();
          }}
        />
      </div>
    </div>
  );
}
