/** Small stroke icons (24-unit grid, drawn at 16px by default). */
const PATHS = {
  board: 'M4 5h4v14H4zM10 5h4v9h-4zM16 5h4v6h-4z',
  blackboard: 'M3 4h18v13H3zM7 21l2-4M17 21l-2-4M7 8h4M13 13l4-4',
  roadmap: 'M4 7h6M8 12h8M12 17h8M4 4v16',
  diamond: 'M12 4l8 8-8 8-8-8z',
  grip: 'M9 6h.01M15 6h.01M9 12h.01M15 12h.01M9 18h.01M15 18h.01',
  checklist: 'M4 7l2 2 3-3M12 8h8M4 15l2 2 3-3M12 16h8',
  archive: 'M3 5h18v4H3zM5 9v10h14V9M10 13h4',
  search: 'M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14zM20 20l-4-4',
  settings:
    'M12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6zM12 3v2.5M12 18.5V21M3 12h2.5M18.5 12H21M5.6 5.6l1.8 1.8M16.6 16.6l1.8 1.8M5.6 18.4l1.8-1.8M16.6 7.4l1.8-1.8',
  export: 'M12 4v11M7.5 10.5 12 15l4.5-4.5M5 19h14',
  plus: 'M12 5v14M5 12h14',
  note: 'M5 5h14v10H10l-5 4z',
  text: 'M5 7h14M5 12h14M5 17h9',
  clock: 'M12 4a8 8 0 1 0 0 16 8 8 0 0 0 0-16zM12 8v4l3 2',
  close: 'M6 6l12 12M18 6 6 18',
  more: 'M6 12h.01M12 12h.01M18 12h.01',
  trash: 'M5 7h14M10 7V5h4v2M7 7l1 12h8l1-12',
  restore: 'M5 12a7 7 0 1 0 2-5M5 4v4h4',
  edit: 'M5 19h4L19 9l-4-4L5 15zM13 7l4 4',
  check: 'M5 12.5 10 17 19 7.5',
  chevron: 'M9 6l6 6-6 6',
  sliders: 'M5 7h9M18 7h1M5 17h3M12 17h7M16 5v4M10 15v4',
} as const;

export type IconName = keyof typeof PATHS;

export function Icon({ name, size = 16, className }: { name: IconName; size?: number; className?: string }) {
  return (
    <svg
      className={className}
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={name === 'more' ? 3 : 1.75}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
    >
      <path d={PATHS[name]} />
    </svg>
  );
}
