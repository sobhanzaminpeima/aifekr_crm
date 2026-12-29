import { ZARINPAL_HOSTS } from '../payment/hosts';

/**
 * The security headers of every answer. src/proxy.ts puts them on, so there is one place for pages,
 * API answers, files, errors and unknown addresses.
 *
 * Something new from outside (a payment page, the shop of a customer, the chat widget on another
 * site) must not widen these rules for everybody. Give its path its own Area below, with only the
 * directives it needs, and a test. Everything else stays closed. Examples: the shop needs its own
 * `frame-ancestors`, a form that goes on to a bank needs its address in `form-action`, and the file
 * of the chat widget needs `Cross-Origin-Resource-Policy: cross-origin`.
 */
export type Area = 'page' | 'pay' | 'api' | 'file';

/** Where the pages under /pay may send somebody, and no other page. */
const BANKS = ZARINPAL_HOSTS;

type Situation = {
  /** Random and new for every page. Only scripts and style elements with it may run. */
  nonce: string;
  /** The public address starts with https, so nobody may ever use http here again. */
  https: boolean;
  development: boolean;
};

export const areaOf = (path: string): Area => {
  if (path === '/api' || path.startsWith('/api/')) return 'api';
  if (path.startsWith('/pay/')) return 'pay';
  return path.startsWith('/_next/') ? 'file' : 'page';
};

const join = (directives: Record<string, string | false>) =>
  Object.entries(directives)
    .filter(([, value]) => value !== false)
    .map(([name, value]) => `${name} ${value}`.trim())
    .join('; ');

/**
 * The combobox of Base UI hides its form input with style="..." in the HTML of the server. Only this
 * exact text is allowed, by its hash. After an update of Base UI a browser test fails if it changed;
 * the error message of the browser then contains the new hash.
 */
const COMBOBOX_STYLE = "'sha256-qEKUM5Nf3NMojcHSmLZ+c8ntxh6x/5XWh7iOAHlGAkI='";

function pagePolicy({ nonce, https, development }: Situation, goesTo: readonly string[]): string {
  return join({
    'default-src': "'none'",
    // strict-dynamic: a script with the nonce may load the other files of Next.js. Browsers without
    // it use 'self'. React needs eval in development, only for better error messages.
    'script-src': `'self' 'nonce-${nonce}' 'strict-dynamic'${development ? " 'unsafe-eval'" : ''}`,
    // Files of our own and the style elements of Base UI, which carry the nonce. Positions that
    // scripts set later are not affected by CSP. The error window of Next.js in development writes
    // styles without a nonce.
    'style-src': development ? "'self' 'unsafe-inline'" : `'self' 'nonce-${nonce}'`,
    'style-src-attr': development ? "'unsafe-inline'" : `'unsafe-hashes' ${COMBOBOX_STYLE}`,
    'img-src': "'self'",
    'font-src': "'self'",
    'connect-src': "'self'",
    'manifest-src': "'self'",
    'object-src': "'none'",
    'frame-src': "'none'",
    'frame-ancestors': "'none'",
    'base-uri': "'none'",
    // The button "pay" is a form, and its answer leads to the bank.
    'form-action': ["'self'", ...goesTo].join(' '),
    'upgrade-insecure-requests': https && '',
  });
}

/** An answer that is no page: nothing in it may run or be framed when somebody opens it. */
const CLOSED_POLICY = join({ 'default-src': "'none'", 'frame-ancestors': "'none'" });

const TWO_YEARS = 2 * 365 * 24 * 60 * 60;

export function securityHeaders(area: Area, situation: Situation): Record<string, string> {
  return {
    'Content-Security-Policy':
      area === 'page' || area === 'pay'
        ? pagePolicy(situation, area === 'pay' ? BANKS : [])
        : CLOSED_POLICY,
    'X-Content-Type-Options': 'nosniff',
    // For old browsers that do not know frame-ancestors.
    'X-Frame-Options': 'DENY',
    // Other sites, for example a payment gateway, see our domain and never the path.
    'Referrer-Policy': 'strict-origin-when-cross-origin',
    'Permissions-Policy':
      'accelerometer=(), camera=(), display-capture=(), geolocation=(), gyroscope=(), magnetometer=(), microphone=(), midi=(), payment=(), usb=()',
    'Cross-Origin-Opener-Policy': 'same-origin',
    'Cross-Origin-Resource-Policy': 'same-origin',
    ...(situation.https && {
      'Strict-Transport-Security': `max-age=${TWO_YEARS}; includeSubDomains`,
    }),
    // Pages and API answers can hold personal data. Files of the build are public and named by hash.
    ...(area !== 'file' && { 'Cache-Control': 'no-store' }),
  };
}
