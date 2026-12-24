import type { platformSupport as fa } from '../fa/platform-support';
import type { Shape } from '../shape';

export const platformSupport = {} as const satisfies Shape<typeof fa>;
