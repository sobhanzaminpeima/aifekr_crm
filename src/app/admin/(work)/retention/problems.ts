import type { Problems } from '@/app/admin/run';
import { PROBLEMS as SHARED } from '../businesses/parts/problems';

export const PROBLEMS: Problems = {
  ...SHARED,
  'care.over': { text: (t) => t('platformCare.problems.over') },
  'care.off': { text: (t) => t('platformCare.problems.over') },
  'care.text': { text: (t) => t('platformCare.problems.text') },
  'care.no_gift': { text: (t) => t('platformCare.problems.no_gift'), field: 'units' },
  'care.too_much': { text: (t) => t('platformCare.problems.too_much'), field: 'units' },
  'care.holdout': { text: (t) => t('platformCare.problems.holdout'), field: 'holdout' },
  'care.number': { text: (t) => t('platformCare.problems.number') },
  'care.rules': { text: (t) => t('platformCare.problems.rules') },
};
