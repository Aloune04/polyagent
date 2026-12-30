import type { BoardColumn } from '@multi-ide/shared';
import { t } from './i18n';

/** The columns of the agile board, as the person reads them. */
export const COLUMN_NAMES: Record<BoardColumn, string> = {
  backlog: t('Backlog'),
  todo: t('À faire'),
  doing: t('En cours'),
  tests: t('Tests'),
  relecture: t('Relecture'),
  validation: t('À valider'),
  done: t('Terminé'),
};
