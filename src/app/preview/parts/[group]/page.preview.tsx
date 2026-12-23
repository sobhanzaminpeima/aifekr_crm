import { notFound } from 'next/navigation';
import { GroupPage } from '@/preview/groups/group-page';
import { GROUPS } from '@/preview/groups/names';
import { isOneOf } from '@/preview/view';

export default async function PartPage({ params }: { params: Promise<{ group: string }> }) {
  const { group } = await params;
  if (!isOneOf(GROUPS, group)) notFound();
  return <GroupPage group={group} />;
}
