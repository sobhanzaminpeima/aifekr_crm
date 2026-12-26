export { agents } from './agents';
import type * as fa from '../fa';
import type { Shape } from '../shape';

import { ui } from './ui';

export { crm } from './crm';
export { help } from './help';
export { invoice } from './invoice';
export { billing } from './billing';
export { trouble } from './trouble';
export { outreach } from './outreach';
export { pilot } from './pilot';
export { platformOperations } from './platform-operations';
export { business } from './business';
export { platform } from './platform';
export { platformBusiness } from './platform-business';
export { platformMoney } from './platform-money';
export { platformPeople } from './platform-people';
export { platformSupport } from './platform-support';
export { security } from './security';
export { shopBot } from './shop';
export { shop } from './shop-pages';
export { showcase } from './showcase';
export { staff } from './staff';
export { support } from './support';
export { person, roles, signin } from './signin';
export { ui };

export const app = {
  name: 'AI Fekr CRM',
  description: 'Customers and sales for your business',
} as const satisfies Shape<typeof fa.app>;

export const home = {
  heading: 'We are still building this',
  text: 'You cannot add customers or orders yet. Each part appears in the menu when it is ready.',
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
