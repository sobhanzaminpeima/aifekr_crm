import type * as fa from '../fa/staff';
import type { Shape } from '../shape';

export const staff = {
  problems: {
    last_owner:
      'This is the only active owner of the business. Make somebody else an owner first, then try again.',
    wrong_receiver: 'The work can only go to another active colleague. Choose somebody else.',
    users_full:
      'All places of the plan of this business are taken. The owner can close the access of somebody or choose a larger plan.',
    invitation_gone:
      'This invitation is not open any more. Ask the person who invited you to send it again.',
  },
} as const satisfies Shape<typeof fa.staff>;
