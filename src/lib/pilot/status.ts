import { readFile, statfs } from 'node:fs/promises';
import { z } from 'zod';
const drill = z.object({ ok: z.boolean(), scope: z.literal('synthetic'), now: z.iso.datetime() });
export function drillStatus(raw: unknown, now = Date.now()) {
  const data = drill.safeParse(raw).data;
  if (!data) return null;
  const age = now - Date.parse(data.now);
  return { checked: new Date(data.now), verified: data.ok && age >= 0 && age < 8 * 86400000 };
}
export async function systemStatus() {
  const fs = await statfs('.').catch(() => null);
  let latest = null;
  try {
    latest = drillStatus(JSON.parse(await readFile('docs/logs/drill/status.json', 'utf8')));
  } catch {
    /* Missing evidence stays unverified. */
  }
  return { latest, disk: fs && fs.blocks ? fs.bavail / fs.blocks >= 0.1 : null };
}
