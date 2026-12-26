import type { Actor } from '@/lib/db';
import { createLogger, type Logger } from '.';

let shared: Logger | undefined;

/**
 * A line for every refusal of a right, so that somebody who tries doors is seen. Only names of
 * actions and ids: never a text, a name or a number of a person.
 */
export function logRefusal(
  { action, actor, businessId }: { action: string; actor: Actor; businessId?: string },
  log: Logger = (shared ??= createLogger(process.env.CRM_LOG_LEVEL || 'info')),
): void {
  log.warn({ action, actorType: actor.type, actorId: actor.id, businessId }, 'access refused');
}
