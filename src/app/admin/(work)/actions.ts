'use server';

import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { noAdminCookie } from '@/lib/http/cookies';
import { staffSessions } from '@/lib/platform';
import { adminToken, requireOpenDoor } from '@/lib/platform/server';

export async function signOutOfAdmin(): Promise<void> {
  await requireOpenDoor();
  await staffSessions().signOut(await adminToken());
  (await cookies()).set(noAdminCookie());
  redirect('/admin/signin');
}
