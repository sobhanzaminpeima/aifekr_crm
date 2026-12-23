/** Texts of the shell and the components. Only this group is sent to the browser. */
export const ui = {
  close: 'بستن',
  cancel: 'انصراف',
  loading: 'در حال آماده کردن…',
  optional: 'اختیاری',
  retry: 'دوباره امتحان کنید',
  backToToday: 'رفتن به امروز',
  money: { toman: '{amount} تومان' },
  nav: {
    skip: 'رفتن به محتوای صفحه',
    main: 'منوی اصلی',
    today: 'امروز',
    more: 'بیشتر',
    collapse: 'جمع کردن منو',
    expand: 'باز کردن منو',
  },
  theme: { label: 'رنگ صفحه', light: 'روشن', dark: 'تیره', system: 'مثل دستگاه' },
  language: { label: 'زبان', fa: 'فارسی', en: 'English' },
  form: {
    problems: {
      one: '{count} مورد باید درست شود.',
      other: '{count} مورد باید درست شود.',
    },
    failed: 'اطلاعات فرستاده نشد. نوشته‌های شما سر جایش است؛ دوباره بفرستید.',
  },
  combobox: { open: 'نشان دادن فهرست', clear: 'پاک کردن انتخاب', empty: 'موردی با این نام نیست.' },
  pages: { label: 'صفحه‌های فهرست', previous: 'قبلی', next: 'بعدی' },
  toast: { region: 'پیام‌های برنامه' },
  noPermission: {
    title: 'اجازه‌ی دیدن این بخش را ندارید',
    text: 'اگر به آن نیاز دارید، از مدیر کسب‌وکار بخواهید دسترسی بدهد.',
  },
  pageError: {
    title: 'این صفحه باز نشد',
    text: 'مشکل از سمت ماست، نه از کار شما. چند لحظه بعد دوباره امتحان کنید.',
    code: 'کد پیگیری',
  },
} as const;
