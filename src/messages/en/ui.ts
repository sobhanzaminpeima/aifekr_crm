import type { ui as fa } from '../fa/ui';
import type { Shape } from '../shape';

export const ui = {
  close: 'Close',
  cancel: 'Cancel',
  loading: 'Getting ready…',
  optional: 'optional',
  retry: 'Try again',
  backToToday: 'Go to Today',
  money: { toman: '{amount} toman' },
  nav: {
    skip: 'Skip to content',
    main: 'Main menu',
    today: 'Today',
    more: 'More',
    collapse: 'Collapse menu',
    expand: 'Expand menu',
  },
  theme: { label: 'Page colour', light: 'Light', dark: 'Dark', system: 'Same as device' },
  language: { label: 'Language', fa: 'فارسی', en: 'English' },
  form: {
    problems: { one: '{count} thing needs a fix.', other: '{count} things need a fix.' },
    failed: 'This was not sent. Your text is still here; please send it again.',
  },
  combobox: { open: 'Show the list', clear: 'Clear the choice', empty: 'Nothing has this name.' },
  pages: { label: 'Pages of the list', previous: 'Previous', next: 'Next' },
  toast: { region: 'Messages of the application' },
  noPermission: {
    title: 'You may not open this part',
    text: 'If you need it, ask the manager of the business to give you access.',
  },
  pageError: {
    title: 'This page did not open',
    text: 'The problem is on our side, not in your work. Please try again in a moment.',
    code: 'Reference',
  },
} as const satisfies Shape<typeof fa>;
