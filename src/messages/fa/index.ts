export { agents } from './agents';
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
  name: 'AI فکر CRM',
  description: 'مدیریت مشتری و فروش برای کسب‌وکار شما',
} as const;

export const home = {
  heading: 'این برنامه در حال ساخت است',
  text: 'هنوز نمی‌توانید مشتری یا سفارش ثبت کنید. هر بخش بعد از آماده شدن، همین‌جا به منو اضافه می‌شود.',
} as const;

export const notFound = {
  title: 'این صفحه پیدا نشد',
  text: 'شاید نشانی اشتباه نوشته شده یا صفحه جابه‌جا شده باشد.',
} as const;

/** Official holidays of Iran with a fixed solar date, named as in the official calendar. */
export const holidays = {
  newYear: 'آغاز نوروز',
  nowruz: 'عید نوروز',
  republic: 'روز جمهوری اسلامی ایران',
  nature: 'روز طبیعت',
  khomeini: 'رحلت حضرت امام خمینی',
  khordad: 'قیام خونین ۱۵ خرداد',
  revolution: 'پیروزی انقلاب اسلامی ایران',
  oil: 'روز ملی شدن صنعت نفت ایران',
} as const;

/** What is wrong with a value, and what to write instead. Used by the server beside a field. */
export const validation = {
  required: 'این قسمت را پر کنید.',
  phone: {
    not_a_number: 'فقط شماره بنویسید، مثل ۰۹۱۲۱۲۳۴۵۶۷.',
    invalid: 'این شماره کامل یا درست نیست. شماره‌ی ثابت را با کد شهر بنویسید.',
  },
  money: ui.amount.problems,
} as const;
