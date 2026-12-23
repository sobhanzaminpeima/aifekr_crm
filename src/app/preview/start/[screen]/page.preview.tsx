import { notFound } from 'next/navigation';
import { START_SCREENS } from '@/preview/areas/names';
import { Setup } from '@/preview/areas/start/setup';
import { SignIn } from '@/preview/areas/start/signin';
import { isOneOf } from '@/preview/view';

export default async function StartScreen({ params }: { params: Promise<{ screen: string }> }) {
  const { screen } = await params;
  if (!isOneOf(START_SCREENS, screen)) notFound();
  return screen === 'signin' ? <SignIn /> : <Setup />;
}
