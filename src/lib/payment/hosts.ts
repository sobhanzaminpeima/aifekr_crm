/** The addresses of Zarinpal. Without any import: the headers of every answer need them too. */
export const HOST = {
  live: 'https://payment.zarinpal.com',
  sandbox: 'https://sandbox.zarinpal.com',
} as const;
export const ZARINPAL_HOSTS: readonly string[] = Object.values(HOST);
