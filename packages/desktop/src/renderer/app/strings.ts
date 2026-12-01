/** Every UI string lives here so a translation can be added later. */
export const t = {
  appName: 'TaskBoard',
  loading: 'Loading…',
  loadFailed: (msg: string) => `Couldn't load your tasks: ${msg}`,
  retry: 'Try again',

  views: { board: 'Board', archive: 'Archive' },

  status: { todo: 'To do', doing: 'Doing', done: 'Done' },
  priority: { high: 'HIGH', med: 'MED', low: 'LOW' },
  priorityName: { high: 'High', med: 'Medium', low: 'Low' },

  search: 'Search tasks',
  allCategories: 'All',
  filterByCategory: 'Filter by category',
  newCategory: 'New category',
  manageCategories: 'Manage categories',
  categoryName: 'Name',
  categoryAbbreviation: 'Short label',
  categoryColor: 'Color',
  rename: 'Rename',
  deleteCategory: 'Delete category',
  deleteCategoryConfirm: (name: string, fallback: string) =>
    `Delete “${name}”? Its tasks move to ${fallback}.`,
  defaultCategoryLocked: 'The main category can be renamed but not deleted.',
  addCategory: 'Add category',

  quickAddPlaceholder: 'Add a task…',
  quickAddCategory: 'Category',
  add: 'Add',

  emptyColumn: { todo: 'Nothing to do yet.', doing: 'Drag a task here when you start it.', done: 'Finished tasks land here.' },
  noMatches: 'No tasks match these filters.',

  markDone: (title: string) => `Mark “${title}” as done`,
  markNotDone: (title: string) => `Mark “${title}” as not done`,
  openNotes: 'Notes',
  hasDescription: 'Has a description',
  notesCount: (n: number) => `${n} note${n === 1 ? '' : 's'}`,
  dueOn: (label: string) => `Due ${label}`,
  overdue: 'Overdue',

  drawer: {
    close: 'Close',
    title: 'Title',
    column: 'Column',
    category: 'Category',
    priority: 'Priority',
    due: 'Due date',
    reminder: 'Reminder',
    clear: 'Clear',
    description: 'Description',
    noDescription: 'No description. Select Edit to add one.',
    edit: 'Edit',
    save: 'Save',
    cancel: 'Cancel',
    preview: 'Preview',
    archive: 'Archive task',
    created: (when: string) => `Created ${when}`,
  },

  notes: {
    title: 'Notes',
    empty: 'No notes yet.',
    placeholder: 'Write a note… (Ctrl+Enter to add)',
    add: 'Add note',
    me: 'me',
    claude: 'claude',
    edited: 'edited',
    edit: 'Edit',
    delete: 'Delete',
    deleteConfirm: 'Delete this note?',
  },

  archived: 'Task archived',
  undo: 'Undo',
  restored: 'Task restored',

  archive: {
    empty: 'The archive is empty. Archived and auto-archived tasks show up here.',
    restore: 'Restore',
    purge: 'Delete permanently',
    purgeConfirm: (title: string) => `Delete “${title}” permanently? This also deletes its notes and can't be undone.`,
    archivedOn: (when: string) => `Archived ${when}`,
    purged: 'Task deleted permanently',
    purgeAll: (n: number) => `Delete all (${n})`,
    purgeAllConfirm: (n: number, filtered: boolean) =>
      `Delete ${n === 1 ? 'this archived task' : `${filtered ? 'these' : 'all'} ${n} archived tasks`} permanently? ` +
      `This also deletes their notes and can't be undone.` +
      (filtered ? ' Only the tasks shown by the current filter are deleted.' : ''),
    purgedAll: (n: number) => `${n} task${n === 1 ? '' : 's'} deleted permanently`,
  },

  export: 'Export JSON',
  exported: (path: string) => `Exported to ${path}`,

  settings: {
    title: 'Settings',
    theme: 'Theme',
    themes: { system: 'System', light: 'Light', dark: 'Dark' },
    switcher: 'View switcher',
    switchers: { tabs: 'Tabs', sidebar: 'Sidebar' },
    autoArchive: 'Archive done tasks after',
    days: 'days',
    priorities: 'Priority labels on cards',
    hotkey: 'Show/hide hotkey',
    hotkeyChange: 'Change',
    hotkeyReset: 'Reset',
    hotkeyRecording: 'Press the new keys… (Esc cancels)',
    hotkeyNeedsModifier: 'Use Ctrl, Alt or Win plus one key.',
    widgetMode: 'Widget',
  },

  widget: {
    title: 'All tasks',
    opacity: 'Opacity',
    close: 'Close widget',
    quickAdd: 'Add to Tasks…',
    empty: 'Nothing here. Add a task below.',
    open: (title: string) => `Open “${title}”`,
    more: 'Widget options',
    mode: 'Position',
    modes: { 'on-desktop': 'On desktop', 'always-on-top': 'Always on top' },
  },

  confirm: 'Confirm',
  cancel: 'Cancel',
  delete: 'Delete',
} as const;
