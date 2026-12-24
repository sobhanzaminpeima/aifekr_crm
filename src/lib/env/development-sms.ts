import { exampleKeyIsAllowed } from './master-keys';

type Source = Record<string, string | undefined>;

/**
 * CRM_SMS=log writes sign-in codes into the log, so whoever reads the log can sign in as anybody. It
 * is allowed only when the application runs on this computer: at a local address, and not as a
 * production server. `npm start` is the one production build that may, see tools/local.mjs.
 */
export const developmentSmsIsAllowed = (source: Source): boolean => {
  const host = URL.parse(source.CRM_APP_URL?.trim() ?? '')?.hostname ?? '';
  return ['127.0.0.1', 'localhost', '[::1]'].includes(host) && exampleKeyIsAllowed(source);
};

export const developmentSmsProblem = (name: string, value: string, source: Source) =>
  name === 'CRM_SMS' && value === 'log' && !developmentSmsIsAllowed(source)
    ? 'is log, which writes sign-in codes into the log. That is only for a local computer'
    : undefined;
