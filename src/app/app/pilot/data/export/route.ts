import { notFound } from 'next/navigation';
import { requireMember } from '@/lib/accounts/server';
import { isForPilot } from '@/lib/developer';
import { requireOwner } from '@/lib/pilot/owners';
import { exportFile } from '../file';

/** The file of the full export, for an owner of this business who has just shown who it is. */
export async function GET(request: Request) {
  if (!isForPilot()) notFound();
  const { businessId, person } = await requireMember();
  if (new URL(request.url).searchParams.get('business') !== businessId) notFound();
  return exportFile(request, { businessId, person, page: '/app/pilot/data' }, requireOwner);
}
