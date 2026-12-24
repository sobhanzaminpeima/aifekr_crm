import { redirect } from 'next/navigation';
import { hrefOf } from '@/preview/business/names';

export default function BusinessStart() {
  redirect(hrefOf({ screen: 'home' }));
}
