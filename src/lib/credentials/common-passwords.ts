/** Names of this product and words that people here put around a number. In small letters. */
const OWN_WORDS =
  /aifekr|aifikr|fekr|crm|admin|password|business|foroosh|moshtari|karbar|modir|رمز|فکر|مشتری|فروش|کاربر|مدیر/g;

/** True when nothing is left of a password but our own words, digits and signs. */
export function isOnlyOwnWords(password: string): boolean {
  const letters = password.toLowerCase().replace(/[^\p{L}]/gu, '');
  return letters !== '' && letters.replace(OWN_WORDS, '') === '';
}

/**
 * Used when the service for leaked passwords cannot be reached. Only those with 12 characters or
 * more, because shorter ones are refused anyway. Each one was in the Pwned Passwords service at
 * least 800 times on 2026-12-23. In small letters.
 */
export const COMMON_PASSWORDS: ReadonlySet<string> = new Set(
  `
  123456789012 1234567890123 12345678901234 123456789012345 1234567890123456 12345678901234567890
  1234567891011 123456789123 123456123456 123123123123 012345678910 0123456789012 987654321012
  098765432112 111111111111 000000000000 222222222222 111122223333 112233445566 123321123321
  121212121212 101010101010 qwertyuiop12 qwertyuiop123 qwertyuiopasdfghjkl qwertyuiop[]
  qwertyuiopasdfghjklzxcvbnm qwerty123456 qwerty1234567 qwerty12345678 qwertyqwerty
  qwerty123456789 1q2w3e4r5t6y 1q2w3e4r5t6y7u 1qaz2wsx3edc 1qaz2wsx3edc4rfv 1qazxsw23edc
  qazwsxedcrfv asdfghjkl123 asdfghjklqwertyuiop zxcvbnm12345 zxcvbnmasdfghjkl
  abcdefghijkl abcdefghijklmnopqrstuvwxyz abcd12345678 abc123456789 abc123abc123 a123456789012
  aa1234567890 password1234 password12345 password123456 passwordpassword password123!
  password@123 p@ssw0rd1234 p@ssword1234 administrator admin1234567 admin123456789 welcome12345
  iloveyou1234 iloveyouiloveyou iloveyou12345 letmein12345 changeme1234 1234qwerasdf
  1234qwerasdfzxcv qwer1234asdf qweasdzxc123 qweqweqweqwe asdasdasdasd aaaaaaaaaaaa xxxxxxxxxxxx
  zzzzzzzzzzzz 999999999999 555555555555 888888888888 666666666666 777777777777 mohammad1234
  mohammad123456 mohammadreza alireza12345 alireza123456 correcthorsebatterystaple 147258369147
  147258369000 159753159753 741852963000 password1234567 google123456 facebook1234 minecraft123
  superman1234 football1234 basketball12 q1w2e3r4t5y6 q1w2e3r4t5y6u7i8 !qaz2wsx#edc
  `
    .trim()
    .split(/\s+/),
);
