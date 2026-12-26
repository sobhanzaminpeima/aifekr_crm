import type { care as fa } from '../fa/care';
import type { Shape } from '../shape';

export const care: Shape<typeof fa> = {
  journeys: {
    welcome: 'Welcome on the first day',
    first_steps: 'Help until the first result',
    first_result: 'First result',
    weekly: 'Report of the week',
    monthly: 'What the month brought',
    unused_feature: 'Something useful is not used',
    use_falls: 'Used less than before',
    bad_experience: 'After a bad experience',
    year_results: 'The year, before a yearly renewal',
    anniversary: 'Anniversary',
    after_leaving: 'After leaving',
    reason_fixed: 'The reason for leaving is fixed',
  },
};
