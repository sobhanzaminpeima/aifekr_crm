/**
 * Pages and settings only for developers: /showcase and the pseudo-language. They are open in
 * `npm run dev`, and in a production build only when the server has CRM_SHOWCASE=on, as the browser
 * tests do. Otherwise they do not exist.
 */
export const isForDevelopers = (env: Record<string, string | undefined> = process.env): boolean =>
  env.NODE_ENV === 'development' || env.CRM_SHOWCASE === 'on';
