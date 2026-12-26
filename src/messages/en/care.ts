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
  choices: {
    title: 'News from support',
    text: 'These messages come only inside the product, and at most two a week. Each person chooses alone.',
    link: 'Choose the news',
    which: 'Which ones do you want?',
    marketing: 'I also want news about new features and offers',
    marketingHint: 'You can take this back at any time.',
    quiet: 'Quiet hours',
    quietText: 'Nothing comes in these hours. The same hour twice means no quiet hours.',
    from: 'From',
    until: 'To',
    submit: 'Save',
    done: 'Your choice is saved',
    sent: 'Last messages',
    sentNone: 'No message has come yet.',
    useless: 'Not useful for me',
    uselessOf: 'This tip is not useful for me: {text}',
    dismissed: 'You said it is not useful',
  },
};
