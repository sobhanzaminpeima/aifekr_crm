import { authenticatorCode } from '@/lib/credentials';

/**
 * The code of the step before this one, for a test that needs the next steps later. It is good only
 * until the next step begins, so not in its last seconds. A timer can end a moment too early, and the
 * code would then be two steps old when it is checked.
 */
export async function earlierCode(key: string): Promise<string> {
  const left = 30_000 - (Date.now() % 30_000);
  if (left < 5000) {
    const next = Date.now() + left;
    while (Date.now() < next) await new Promise((done) => setTimeout(done, next - Date.now() + 5));
  }
  return authenticatorCode(key, new Date(Date.now() - 30_000));
}
