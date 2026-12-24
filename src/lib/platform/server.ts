import { headers } from 'next/headers';
import { notFound, redirect } from 'next/navigation';
import { cache } from 'react';
import { platformDatabase, type PlatformScope } from '@/lib/db';
import { sentAdminCookie } from '@/lib/http/cookies';
import { staffSessions } from '.';
import { mayPlatform, type PlatformAction } from './actions';
import { adminDoor } from './door';
import { platformProofOf, type PlatformProof } from './proof';
import type { StaffSession } from './session';

// For the pages and server actions of /admin.

export const adminToken = async () => sentAdminCookie((await headers()).get('cookie'));

/**
 * For what needs no session: the pages and actions of the sign-in call this first. A server action can
 * be sent to any address of the site, so the door in src/proxy.ts alone does not hold it back.
 */
export async function requireOpenDoor(): Promise<void> {
  if (!adminDoor().isOpen(await headers())) notFound();
}

/** null: nobody is signed in to /admin, or it is closed here. A session of /app does not count. */
export const staffSignedIn = cache(async () =>
  adminDoor().isOpen(await headers()) ? staffSessions().open(await adminToken()) : null,
);

/** For somebody who is not signed in to /admin, the page does not exist. */
export const requireStaff = async (): Promise<StaffSession> =>
  (await staffSignedIn()) ?? notFound();

/**
 * Every page of /admin starts with this. It shows who is there and hides what is not theirs; the
 * service that gives or changes data still asks authorizePlatform().
 */
export async function requirePlatform(action: PlatformAction): Promise<StaffSession> {
  const staff = await requireStaff();
  return mayPlatform(staff.role, action) ? staff : redirect('/admin/no-access');
}

/** Runs one piece of work as this person. `proof` is there only shortly after a proof. */
export const asStaff = async <T>(
  staff: StaffSession,
  work: (scope: PlatformScope, proof: PlatformProof | undefined) => Promise<T>,
): Promise<T> =>
  platformDatabase().withPlatform({ type: 'support', id: staff.staffId }, (scope) =>
    work(scope, platformProofOf(staff)),
  );

const HERE = /^\/admin(?:\/[\w-]+)*(?:\?[\w=&%.-]*)?$/;
/** Only a page of /admin, never the sign-in itself. */
export const adminPath = (value: unknown): string =>
  typeof value === 'string' && HERE.test(value) && !value.startsWith('/admin/signin')
    ? value
    : '/admin';

/** After "proof.needed": the page where people show again who they are, and back to `next`. */
export const adminProofPage = (next: string) =>
  `/admin/prove?next=${encodeURIComponent(adminPath(next))}`;
