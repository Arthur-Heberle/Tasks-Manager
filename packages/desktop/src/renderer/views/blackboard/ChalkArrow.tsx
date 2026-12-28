import {
  useInternalNode,
  useReactFlow,
  useViewport,
  ViewportPortal,
  type ConnectionLineComponentProps,
  type Edge,
  type EdgeProps,
} from '@xyflow/react';
import { useRef, useState, type DOMAttributes, type PointerEvent } from 'react';
import type { BoardPoint } from '../../../shared/api.js';
import { t } from '../../app/strings.js';
import { chalkArrow, nearestCurve, toBoard, toRelative, type ArrowShape, type Rect } from './arrow.js';

export interface ArrowData extends Record<string, unknown> {
  label: string;
  unlinkLabel: string;
  /** Hand-made shape, relative to the two items. Empty: automatic curve. */
  points: readonly BoardPoint[];
  /** Shows the points and the unlink button. */
  selected: boolean;
  onSelect(): void;
  onShape(points: BoardPoint[]): void;
  onUnlink(): void;
}
export type ArrowEdge = Edge<ArrowData, 'chalk'>;

type Measured = NonNullable<ReturnType<typeof useInternalNode>>;

/** Pointer travel (screen px) before a press becomes a drag. */
const DRAG_THRESHOLD = 4;

function rectOf(node: Measured): Rect {
  const { x, y } = node.internals.positionAbsolute;
  return { x, y, width: node.measured.width ?? 0, height: node.measured.height ?? 0 };
}

/**
 * Task → milestone. Dragging the line adds a point there and bends it; dragging a point moves it. The wide
 * invisible path makes the thin chalk line easy to grab.
 */
export function ChalkArrow({ source, target, data }: EdgeProps<ArrowEdge>) {
  const from = useInternalNode(source);
  const to = useInternalNode(target);
  const { screenToFlowPosition } = useReactFlow();
  /** The shape while it is being dragged. */
  const [draft, setDraft] = useState<BoardPoint[] | null>(null);
  const drag = useRef<{ x: number; y: number; index: number; isNew: boolean; points?: BoardPoint[] } | null>(null);
  if (!from || !to || !data) return null;

  const [a, b] = [rectOf(from), rectOf(to)];
  const relative = draft ?? data.points;
  const points = relative.map((p) => toBoard(a, b, p));
  const shape = chalkArrow(a, b, source, points);

  const press = (e: PointerEvent<Element>, index?: number) => {
    // Shift+drag draws the selection box, also when it starts on an arrow.
    if (e.button !== 0 || e.shiftKey || e.ctrlKey || e.metaKey) return;
    e.stopPropagation();
    e.currentTarget.setPointerCapture?.(e.pointerId);
    const at = screenToFlowPosition({ x: e.clientX, y: e.clientY });
    drag.current = { x: e.clientX, y: e.clientY, index: index ?? nearestCurve(shape.curves, at), isNew: index === undefined };
  };
  const move = (e: PointerEvent) => {
    const d = drag.current;
    if (!d) return;
    if (!d.points && Math.hypot(e.clientX - d.x, e.clientY - d.y) < DRAG_THRESHOLD) return;
    if (!d.points) data.onSelect();
    const at = toRelative(a, b, screenToFlowPosition({ x: e.clientX, y: e.clientY }));
    d.points = (d.points ?? data.points).toSpliced(d.index, d.isNew ? 0 : 1, at);
    d.isNew = false;
    setDraft(d.points);
  };
  const release = () => {
    if (drag.current?.points) data.onShape(drag.current.points);
    cancel();
  };
  const cancel = () => {
    drag.current = null;
    setDraft(null);
  };
  const dragging = { onPointerMove: move, onPointerUp: release, onPointerCancel: cancel };

  return (
    <>
      <g className={`bb-arrow${data.selected ? ' is-selected' : ''}`} data-testid="arrow" aria-label={data.label}>
        <title>{t.blackboard.arrowHint}</title>
        {/* nopan: dragging here must not move the canvas. */}
        <path
          className="bb-arrow__hit nopan"
          d={shape.line}
          onPointerDown={(e) => press(e)}
          {...dragging}
          onClick={data.onSelect}
        />
        <path className="bb-arrow__dust" d={shape.line} />
        <path className="bb-arrow__line" d={shape.line} />
        <path className="bb-arrow__line" d={shape.head} />
      </g>
      {data.selected && (
        // Above the cards, so a point behind one can still be reached.
        <ViewportPortal>
          <ArrowControls
            points={points}
            handle={shape.handle}
            unlinkLabel={data.unlinkLabel}
            onUnlink={data.onUnlink}
            busy={draft !== null}
            onPress={press}
            dragging={dragging}
            onRemove={(index) => data.onShape(data.points.toSpliced(index, 1))}
          />
        </ViewportPortal>
      )}
    </>
  );
}

interface ArrowControlsProps {
  points: readonly BoardPoint[];
  handle: ArrowShape['handle'];
  unlinkLabel: string;
  busy: boolean;
  onUnlink(): void;
  onPress(e: PointerEvent<Element>, index: number): void;
  dragging: Pick<DOMAttributes<Element>, 'onPointerMove' | 'onPointerUp' | 'onPointerCancel'>;
  onRemove(index: number): void;
}

/** The selected arrow's points and × button. They keep their size on screen at any zoom. */
function ArrowControls({ points, handle, unlinkLabel, busy, onUnlink, onPress, dragging, onRemove }: ArrowControlsProps) {
  const { zoom } = useViewport();
  const at = (p: BoardPoint) => ({ transform: `translate(${p.x}px, ${p.y}px) scale(${1 / zoom}) translate(-50%, -50%)` });
  const away = 24 / zoom;
  return (
    <>
      {points.map((p, i) => (
        <button
          key={i}
          type="button"
          tabIndex={-1}
          className="bb-dot nopan"
          style={at(p)}
          aria-label={t.blackboard.bend(i + 1)}
          title={t.blackboard.bendHint}
          onPointerDown={(e) => onPress(e, i)}
          {...dragging}
          onDoubleClick={() => onRemove(i)}
        />
      ))}
      {!busy && (
        <button
          type="button"
          className="bb-unlink nopan"
          style={at({ x: handle.x + handle.nx * away, y: handle.y + handle.ny * away })}
          aria-label={unlinkLabel}
          title={unlinkLabel}
          onClick={onUnlink}
        >
          ×
        </button>
      )}
    </>
  );
}

/** The arrow while it is being drawn: from the card to the pointer. */
export function DrawingArrow({ fromNode, toX, toY }: ConnectionLineComponentProps) {
  const { line, head } = chalkArrow(rectOf(fromNode), { x: toX, y: toY, width: 0, height: 0 }, fromNode.id);
  return (
    <g className="bb-arrow bb-arrow--drawing">
      <path className="bb-arrow__line" d={line} />
      <path className="bb-arrow__line" d={head} />
    </g>
  );
}
