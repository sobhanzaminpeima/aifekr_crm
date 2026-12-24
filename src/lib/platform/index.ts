import { platformDatabase } from '@/lib/db';
import { createStaffSessions } from './session';

let shared: ReturnType<typeof createStaffSessions> | undefined;
/** The sessions of /admin on this server. Only behind the door of src/proxy.ts. */
export const staffSessions = () => (shared ??= createStaffSessions(platformDatabase()));
