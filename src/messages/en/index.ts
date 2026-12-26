export { agents } from './agents';
export { automation } from './automation';
import type * as fa from '../fa';
import type { Shape } from '../shape';

import { ui } from './ui';

export { care } from './care';
export { connect } from './connect';
export { crm } from './crm';
export { helpers } from './helpers';
export { help } from './help';
export { invoice } from './invoice';
export { billing } from './billing';
export { talk } from './talk';
export { trouble } from './trouble';
export { outreach } from './outreach';
export { pilot } from './pilot';
export { platformOperations } from './platform-operations';
export { business } from './business';
export { partner } from './partner';
export { platform } from './platform';
export { platformAdviser } from './platform-adviser';
export { platformAgents } from './platform-agents';
export { platformCare } from './platform-care';
export { platformBusiness } from './platform-business';
export { platformMoney } from './platform-money';
export { platformPeople } from './platform-people';
export { platformResellers } from './platform-resellers';
export { provider } from './provider';
export { platformSupport } from './platform-support';
export { reports } from './reports';
export { security } from './security';
export { shopBot } from './shop';
export { shop } from './shop-pages';
export { showcase } from './showcase';
export { site } from './site';
export { staff } from './staff';
export { support } from './support';
export { person, roles, signin } from './signin';
export { ui };

export const app = {
  name: 'AI Fekr CRM',
  description: 'Customers and sales for your business',
} as const satisfies Shape<typeof fa.app>;

export const home = {
  heading: 'A digital sales team for your business',
  text: 'Assistants prepare the answers, the follow-ups, the orders and the invoices. You only decide.',
  soon: 'The parts for daily work are not open yet',
  soonText:
    'Your account and your business are ready. Each part appears in the menu when it opens.',
} as const satisfies Shape<typeof fa.home>;

export const notFound = {
  title: 'We could not find this page',
  text: 'The address may be wrong, or the page may have moved.',
} as const satisfies Shape<typeof fa.notFound>;

export const holidays = {
  newYear: 'Start of Nowruz',
  nowruz: 'Nowruz',
  republic: 'Islamic Republic Day',
  nature: 'Nature Day',
  khomeini: 'Passing of Imam Khomeini',
  khordad: 'Uprising of 15 Khordad',
  revolution: 'Victory of the Islamic Revolution',
  oil: 'Nationalisation of the Oil Industry',
} as const satisfies Shape<typeof fa.holidays>;

export const validation = {
  required: 'Please fill this in.',
  phone: {
    not_a_number: 'Write only the number, for example 09121234567.',
    invalid: 'This number is not complete or not correct. Add the area code to a landline.',
  },
  money: ui.amount.problems,
} as const satisfies Shape<typeof fa.validation>;
