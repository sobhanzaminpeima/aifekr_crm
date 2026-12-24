import { readReadiness } from '@/lib/health';
import { requestLogger } from '@/lib/log';

// Answer from the running process, never from the build.
export const dynamic = 'force-dynamic';

/** Says whether this process can work: 503 when the database, Redis or the storage is down. */
export async function GET() {
  const { ok, services, problems, fresh } = await readReadiness();
  if (fresh && !ok) {
    const log = requestLogger();
    for (const [service, err] of Object.entries(problems)) {
      log.error({ err, service }, 'a service does not answer');
    }
  }
  return Response.json(
    { status: ok ? 'ok' : 'down', services },
    { status: ok ? 200 : 503, headers: { 'Cache-Control': 'no-store' } },
  );
}
