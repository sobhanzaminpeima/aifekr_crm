import { notFound } from 'next/navigation';
import { FramePage } from '@/preview/groups/frames';
import { FRAMES } from '@/preview/groups/names';
import { isOneOf } from '@/preview/view';

export default async function PartFramePage({ params }: { params: Promise<{ frame: string }> }) {
  const { frame } = await params;
  if (!isOneOf(FRAMES, frame)) notFound();
  return <FramePage frame={frame} />;
}
