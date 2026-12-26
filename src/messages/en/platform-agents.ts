import type { platformAgents as fa } from '../fa/platform-agents';
import type { Shape } from '../shape';

export const platformAgents: Shape<typeof fa> = {
  title: 'Assistants',
  text: 'What the assistants did in all businesses, as numbers only. No conversation is shown here.',
  all: 'all assistants',
  allStopped:
    'All assistants are stopped. Messages still arrive, and the people of each business answer them.',
  numbers: 'The last {count} days',
  numbersText:
    'Done means that an answer or a report was ready. Handed over means that a person got the work.',
  assistant: 'Assistant',
  runs: 'Runs',
  helped: 'Done',
  handed: 'Handed over',
  asked: 'Suggestions',
  refused: 'Refused',
  cost: 'Cost',
  control: 'State',
  objections: '{count} objections to credits in these days.',
  versions: 'Versions and model of each assistant',
  isOn: 'Allowed',
  isStopped: 'Stopped',
  stop: 'Stop',
  start: 'Start',
  stopTitle: 'Stop {name}',
  startTitle: 'Start {name}',
  stopText:
    'From now on no new work begins, and approved work that is not done yet is not carried out. Nothing is deleted.',
  startText:
    'It works again from now on. Approved work that has not expired can be carried out again.',
  stopDone: 'Stopped',
  startDone: 'Started',
  already: 'It is in this state already. Reload the page.',
  providers: 'Model companies',
  providersText: 'When a company is stopped, every assistant that uses it stops.',
  names: { local: 'Own model', compatible: 'OpenAI', anthropic: 'Anthropic' },
  businesses: 'Stopped businesses',
  businessesText: 'To stop the assistants of one business, come here from its page.',
  noBusiness: 'We have not stopped the assistants of any business.',
  ceilings: 'Highest level',
  ceilingsText:
    'This only lowers. Raising a level is always up to the owner of the business, and work without approval stays locked for everybody until it is allowed separately.',
  byPlan: 'By plan',
  byIndustry: 'By industry',
  ceiling: 'Highest level',
  ceilingOf: 'Highest level for {name}',
  ceilingText: 'It counts from now on for all businesses of this group.',
  change: 'Change',
  saved: 'Saved',
  link: 'Assistants of this business',
};
