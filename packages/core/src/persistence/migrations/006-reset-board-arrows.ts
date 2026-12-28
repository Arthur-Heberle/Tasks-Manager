import type { Migration } from './index.js';

/**
 * A Board arrow loses its hand-made shape when its link is removed or changed, wherever that happens (Board,
 * task details, Claude). Also drops the shapes left behind by links removed before this.
 */
export const migration006ResetBoardArrows: Migration = {
  version: 6,
  name: 'reset-board-arrows',
  up(db) {
    db.exec(`
      DELETE FROM board_arrows
      WHERE milestone_id IS NOT (SELECT milestone_id FROM tasks WHERE tasks.id = board_arrows.task_id);

      CREATE TRIGGER board_arrows_reset AFTER UPDATE OF milestone_id ON tasks
      WHEN OLD.milestone_id IS NOT NEW.milestone_id
      BEGIN
        DELETE FROM board_arrows WHERE task_id = NEW.id;
      END;
    `);
  },
};
