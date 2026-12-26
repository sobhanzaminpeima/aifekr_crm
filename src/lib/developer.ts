/**
 * Pages and settings only for developers: /showcase and the pseudo-language. They are open in
 * `npm run dev`, and in a production build only when the server has CRM_SHOWCASE=on, as the browser
 * tests do. Otherwise they do not exist.
 */
export const isForDevelopers = (env: Record<string, string | undefined> = process.env): boolean =>
  env.NODE_ENV === 'development' || env.CRM_SHOWCASE === 'on';

/**
 * The CRM itself: customers, deals, tasks, inbox, agents and the pilot page. A server of the pilot
 * opens them with CRM_PILOT=on, without the pages for developers.
 */
export const isForPilot = (env: Record<string, string | undefined> = process.env): boolean =>
  isForDevelopers(env) || env.CRM_PILOT === 'on';
