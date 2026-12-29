// Apart from the service, so that the form in the browser can use it too.
export const MAX_TEXT = 4000;
/** With the rest of the form below the limit for one request. */
export const FILE_LIMITS = { kinds: ['pdf', 'image'], maxBytes: 900_000 } as const;
