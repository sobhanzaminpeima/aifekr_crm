export { showcase } from './showcase';
export { ui } from './ui';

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
  money: {
    format: 'مبلغ را فقط با رقم بنویسید، مثل ۱۲۵۰۰۰.',
    negative: 'مبلغ نمی‌تواند منفی باشد.',
    too_precise: 'این مبلغ رقم اعشار بیشتری از حد مجاز دارد.',
    too_large: 'این مبلغ خیلی بزرگ است.',
  },
} as const;
