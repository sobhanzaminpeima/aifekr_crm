import type { Shape } from '../shape';
import type { platformAdviser as fa } from '../fa/platform-adviser';

export const platformAdviser: Shape<typeof fa> = {
  brief: 'Morning report of the adviser',
  text: 'Every morning the adviser asks the same fixed questions. It only suggests, and it cannot do anything itself.',
  none: 'There is no report yet',
  noneText: 'The first one is ready tomorrow at 6 in the morning.',
  days: 'Earlier days',
  leaving: 'Who may leave',
  leavingNone: 'Nobody seems to be leaving.',
  leavingLine: 'Monthly income: {monthly}. {reasons}',
  leavingDo: 'Suggestion: begin at the top and call today.',
  upgrade: 'Who is ready for a larger plan',
  upgradeNone: 'Nobody is near a limit.',
  users: '{used} of {limit} people of the plan',
  credits: '{used} of {limit} units of this month',
  upgradeDo: 'Suggestion: show the next plan before the limit is reached.',
  costly: 'Who costs more than they pay',
  costlyNone: 'No business costs more than it pays.',
  costlyLine: 'Cost of 30 days: {cost}, monthly price: {monthly}',
  costlyDo: 'Suggestion: look at the limits or the model of these businesses.',
  failing: 'What is failing',
  failingNone: 'There is no open alert.',
  failingDo: 'Suggestion: follow it on the page of the health.',
  gone: 'A deleted business',
};
