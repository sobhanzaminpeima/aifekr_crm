/** Next.js calls this once when the server starts, before the first request. */
export async function register() {
  if (process.env.NEXT_RUNTIME === 'nodejs') {
    const { checkEnvOrExit } = await import('@/lib/env/startup');
    checkEnvOrExit();
  }
}
