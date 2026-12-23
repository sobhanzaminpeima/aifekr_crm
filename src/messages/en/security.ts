import type * as fa from '../fa/security';
import type { Shape } from '../shape';

export const security = {
  proofNeeded: 'For this, please show once more that it is you.',
  alerts: {
    new_device: 'A new device signed in to your account: {device}. If it was not you, sign it out.',
    password_changed: 'The password of your account was changed.',
    passkey_added: 'The passkey "{name}" was added to your account.',
    passkey_removed: 'The passkey "{name}" was removed from your account.',
    authenticator_added: 'An authenticator app was connected to your account.',
    authenticator_removed: 'The authenticator app was removed from your account.',
    recovery_codes_made: 'New recovery codes were made. The older ones no longer work.',
    recovery_code_used: 'A recovery code was used to sign in to your account.',
    phone_change_started:
      'Somebody asked to change the number of your account to {phone}. If it was not you, cancel it now.',
    phone_change_cancelled: 'The change of your number to {phone} was cancelled.',
    phone_changed: 'The number of your account is now {phone}.',
    role_changed: 'Your role in "{business}" was changed.',
    access_closed: 'Your access to "{business}" was closed.',
    ownership_received: 'You are now an owner of "{business}".',
  },
} as const satisfies Shape<typeof fa.security>;
