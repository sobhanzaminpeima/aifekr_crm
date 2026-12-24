import { notFound } from 'next/navigation';
import { Prototype } from '@/preview/prototype';
import { isOneOf, DIRECTIONS, SCREENS } from '@/preview/view';

type Props = { params: Promise<{ direction: string; screen: string }> };

export default async function PrototypePage({ params }: Props) {
  const { direction, screen } = await params;
  if (!isOneOf(DIRECTIONS, direction) || !isOneOf(SCREENS, screen)) notFound();
  return <Prototype direction={direction} screen={screen} />;
}
