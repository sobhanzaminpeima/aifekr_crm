import { expect, it } from 'vitest';
import { soundsLikeUs } from '@/lib/resellers/brand';

it('knows our name also when somebody hides it', () => {
  for (const name of [
    'AIFekr',
    'A.I. Fekr CRM',
    'ai-fekr',
    'АIFеkr',
    'A1F3kr',
    'AI فکر',
    'ای‌آی فكر',
    'ای.آی.فکر',
  ])
    expect(soundsLikeUs(name), name).toBe(true);
  for (const name of ['فناوران آفتاب', 'Fekr Bartar', 'هوش برتر', 'فکر نو', 'Al Fekr'])
    expect(soundsLikeUs(name), name).toBe(false);
});
