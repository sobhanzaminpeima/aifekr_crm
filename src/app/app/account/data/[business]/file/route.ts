import { notFound } from 'next/navigation';
import { z } from 'zod';
import { exportFile } from '@/app/app/pilot/data/file';
import { requireSignedIn } from '@/lib/accounts/server';
import { isForPilot } from '@/lib/developer';
import { requireClosedOwner } from '@/lib/pilot/closed';

/** The export of a suspended business, for its owner. */
export async function GET(request: Request, { params }: { params: Promise<{ business: string }> }) {
  const businessId = z.uuid().safeParse((await params).business).data;
  if (!isForPilot() || !businessId) notFound();
  const person = await requireSignedIn();
  const page = `/app/account/data/${businessId}`;
  return exportFile(request, { businessId, person, page }, requireClosedOwner);
}
