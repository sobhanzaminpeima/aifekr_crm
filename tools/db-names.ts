/** Same server and user, another database. Names: <db>, <db>_test and <db>_shadow. */
export function siblingUrl(url: string, suffix: '_test' | '_shadow') {
  const sibling = new URL(url);
  sibling.pathname += suffix;
  return sibling.href;
}

export const databaseName = (url: string) => decodeURIComponent(new URL(url).pathname.slice(1));
