export { agents } from './agents';
export { automation } from './automation';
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
  name: 'AI فکر CRM',
  description: 'مدیریت مشتری و فروش برای کسب‌وکار شما',
} as const;

export const home = {
  heading: 'تیم دیجیتال فروش برای کسب‌وکار شما',
  text: 'جواب مشتری، پیگیری، سفارش و فاکتور را دستیارها آماده می‌کنند. شما فقط تصمیم می‌گیرید.',
  /** In /app of an installation where the parts for daily work are not open. */
  soon: 'هنوز بخش‌های کار روزانه باز نشده‌اند',
  soonText: 'حساب و کسب‌وکار شما آماده است. هر بخش که باز شود، همین‌جا به منو اضافه می‌شود.',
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
