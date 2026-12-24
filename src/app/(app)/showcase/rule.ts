import { notFound } from 'next/navigation';
import { isForDevelopers } from '@/lib/developer';

export function requireShowcase() {
  if (!isForDevelopers()) notFound();
}
