// Answer from the running process, never from the build.
export const dynamic = 'force-dynamic';

/** Says only that the process is up. It does not check the database or other services. */
export function GET() {
  return Response.json({ status: 'ok' }, { headers: { 'Cache-Control': 'no-store' } });
}
