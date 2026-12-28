import { useInternalNode, type ConnectionLineComponentProps, type Edge, type EdgeProps } from '@xyflow/react';
import { chalkArrow, type Rect } from './arrow.js';

export type ArrowEdge = Edge<{ label: string }, 'chalk'>;

type Measured = NonNullable<ReturnType<typeof useInternalNode>>;

function rectOf(node: Measured): Rect {
  const { x, y } = node.internals.positionAbsolute;
  return { x, y, width: node.measured.width ?? 0, height: node.measured.height ?? 0 };
}

/** Task → milestone. The wide invisible path makes the thin chalk line easy to click (which unlinks). */
export function ChalkArrow({ source, target, data }: EdgeProps<ArrowEdge>) {
  const from = useInternalNode(source);
  const to = useInternalNode(target);
  if (!from || !to) return null;
  const { line, head } = chalkArrow(rectOf(from), rectOf(to), source);
  return (
    <g className="bb-arrow" data-testid="arrow" aria-label={data?.label}>
      <title>{data?.label}</title>
      <path className="bb-arrow__hit" d={line} />
      <path className="bb-arrow__dust" d={line} />
      <path className="bb-arrow__line" d={line} />
      <path className="bb-arrow__line" d={head} />
    </g>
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
