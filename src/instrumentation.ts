import type { Instrumentation } from 'next';

/** Next.js calls this once when the server starts, before the first request. */
export async function register() {
  if (process.env.NEXT_RUNTIME === 'nodejs') {
    const { checkEnvOrExit } = await import('@/lib/env/startup');
    checkEnvOrExit();
  }
}

/** Every error that a page, a route or a server action did not catch. */
export const onRequestError: Instrumentation.onRequestError = async (error, _request, context) => {
  if (process.env.NEXT_RUNTIME !== 'nodejs') return;
  const { reportError } = await import('@/lib/report');
  await reportError(error, context.routePath);
};
