import { cookies } from 'next/headers';
import { cache } from 'react';
import { preferencesFrom } from '.';

/**
 * The server puts the theme and the language into <html> itself. So the first paint is right, and no
 * inline script is needed that a strict CSP would have to allow.
 */
export const readPreferences = cache(async () => {
  const jar = await cookies();
  return preferencesFrom((name) => jar.get(name)?.value);
});
