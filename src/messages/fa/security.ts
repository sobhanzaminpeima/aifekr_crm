/** The security of one person: proofs, devices, alerts, change of the number, recovery. */
export const security = {
  proofNeeded: 'برای این کار یک بار دیگر نشان دهید که خودتان هستید.',
  /** One for each kind in src/lib/alerts. */
  alerts: {
    new_device: 'از یک دستگاه تازه وارد حسابتان شدند: {device}. اگر شما نبودید، آن را خارج کنید.',
    password_changed: 'رمز حسابتان عوض شد.',
    passkey_added: 'کلید عبور «{name}» به حسابتان اضافه شد.',
    passkey_removed: 'کلید عبور «{name}» از حسابتان حذف شد.',
    authenticator_added: 'برنامه‌ی رمز یک‌بارمصرف به حسابتان وصل شد.',
    authenticator_removed: 'برنامه‌ی رمز یک‌بارمصرف از حسابتان جدا شد.',
    recovery_codes_made: 'کدهای بازیابی تازه ساخته شد. کدهای قبلی دیگر کار نمی‌کنند.',
    recovery_code_used: 'با یکی از کدهای بازیابی وارد حسابتان شدند.',
    phone_change_started:
      'درخواست شد شماره‌ی حسابتان به {phone} عوض شود. اگر کار شما نیست، همین حالا آن را لغو کنید.',
    phone_change_cancelled: 'درخواست عوض کردن شماره به {phone} لغو شد.',
    phone_changed: 'شماره‌ی حسابتان به {phone} عوض شد.',
    role_changed: 'نقش شما در «{business}» عوض شد.',
    access_closed: 'دسترسی شما به «{business}» بسته شد.',
    ownership_received: 'شما حالا صاحب «{business}» هستید.',
  },
} as const;
