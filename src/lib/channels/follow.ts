/** How a message that nobody asked for is known in the inbox. */
export const FOLLOW_KEY = 'follow:';
/** The approval slip that it came from. */
export const slipOf = (dedupe: string): string | null =>
  dedupe.startsWith(FOLLOW_KEY) ? dedupe.slice(FOLLOW_KEY.length) : null;
