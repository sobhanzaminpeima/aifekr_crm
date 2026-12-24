import type { platform as fa } from '../fa/platform';
import type { Shape } from '../shape';

export const platform = {
  nav: {
    home: 'Start',
    customers: 'Customers',
    product: 'Product',
    platform: 'Platform',
  },
  roles: {
    owner: 'Owner of the platform',
    support: 'Support',
    finance: 'Finance',
    technical: 'Technical',
  },
  signOut: 'Leave the administration',
  emergency:
    'You are signed in with the emergency account. Every owner of the platform was told. Do only what is necessary, then leave.',
  noAccess: 'Your role may not open this part. If you need it, ask an owner of the platform.',
  home: {
    title: 'Platform administration',
    noneTitle: 'No part for you',
    noneText: 'Each part appears here and in the menu when it is ready and your role allows it.',
  },
  problems: {
    denied: 'Your role does not allow this.',
    not_found: 'This was not found. It may have changed in the meantime.',
    approval_needed: 'This needs the yes of a second person. Send a request first.',
    approval_over: 'This request is not open any more.',
    approval_own: 'Somebody else has to approve your own request.',
    approval_reason: 'Write the reason in a few words, at most 500 letters.',
    last_owner:
      'This person is the only owner of an active business. First add another owner, or suspend that business.',
  },
  alerts: {
    new_device:
      'Somebody signed in to the administration on a new device: {device}. If it was not you, sign it out.',
    sign_in_failed: 'Somebody tried several times to sign in to the administration with your name.',
    password_changed: 'Your password for the administration was changed.',
    factor_added: 'A new way to sign in to the administration was added to your account.',
    factor_removed: 'A way to sign in to the administration was removed from your account.',
    recovery_code_used: 'One of your recovery codes for the administration was used.',
    recovery_codes_made: 'New recovery codes were made. The older ones do not work any more.',
    passkey_suspicious:
      'A sign-in with the passkey “{name}” was refused, because there may be a copy of it.',
    emergency_used:
      'Somebody signed in to the administration with the emergency account: {device}. Please check it now.',
    staff_added: '{person} joined the staff of the platform.',
    staff_changed: 'The access of {person} to the administration was changed.',
    approval_waiting: '{person} needs the yes of a second person for a sensitive action.',
    approval_decided: '{person} answered your request for approval.',
    support_opened: '“{business}” opened support access.',
  },
} as const satisfies Shape<typeof fa>;
