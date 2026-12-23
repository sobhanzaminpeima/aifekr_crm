import type * as fa from '../fa/business';
import type { Shape } from '../shape';

export const business = {
  industries: {
    online_business: 'Startup or online business',
    instagram_shop: 'Instagram shop',
    manufacturing: 'Manufacturing',
    trading: 'Trading',
    hardware: 'Tools and hardware',
    building_equipment: 'Building equipment',
    medical_equipment: 'Medical equipment',
    clinic: 'Beauty or health clinic',
    services_repairs: 'Services and repairs',
    education: 'School or institute',
    immigration_tourism: 'Immigration and tourism',
    legal: 'Law and legal advice',
    contracting: 'Contractor',
    software_it: 'Software and IT',
    advertising_consulting: 'Advertising and business advice',
    real_estate: 'Real estate',
    insurance: 'Insurance agency',
  },
  modules: {
    invoices: 'Invoices and payments',
    support: 'Support',
    loyalty: 'Loyalty club',
    campaigns: 'Campaigns',
    projects: 'Projects',
    shop: 'Online shop',
    point_of_sale: 'Point of sale',
    branches: 'Branches',
    telephony: 'Telephony',
    inventory: 'Inventory and purchasing',
    accounting: 'Accounting',
    hr: 'Staff and payroll',
    production: 'Production and distribution',
  },
  problems: {
    name: 'Write a name that is not longer than 100 letters.',
    industry: 'Choose your kind of work from the list.',
  },
} as const satisfies Shape<typeof fa.business>;
