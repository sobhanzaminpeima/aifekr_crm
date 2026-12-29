// Whole questions only. The inbox accepts either language in any business.
export const statusQuestions = [
  /^(?:سفارش(?:م| من)?|بسته(?:ام| من)?) کجا(?:ست|س| رسید| است| هست)$/,
  /^(?:پیگیری|وضعیت) سفارش(?:م| من)?$/,
  /^سفارش(?:م| من)? (?:اماده است|کجاست الان|به کجا رسیده|کی میرسه)$/,
  /^سفارش(?:م| من)? (?:چی شد|ارسال شد|به کجا رسید)$/,
  /^(?:where is my order|where's my order|track my order|order status)$/,
];
export const numberedQuestions = [
  /^سفارش (?:شماره )?#?(\d+) کجاست$/,
  /^(?:وضعیت|پیگیری) سفارش (?:شماره )?#?(\d+)$/,
  /^(?:where is (?:my )?order|track order|order status) #?(\d+)$/,
  /^(?:سفارش من کجاست|سفارشم کجاست|where is my order)[؟?]? #?(\d+)$/,
];
