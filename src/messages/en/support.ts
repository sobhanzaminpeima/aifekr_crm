import type { support as fa } from '../fa/support';
import type { Shape } from '../shape';

export const support = {} as const satisfies Shape<typeof fa>;
