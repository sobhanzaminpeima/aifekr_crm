import { House, type LucideIcon } from 'lucide-react';
import type { UiKey } from '@/lib/i18n/translate';

type NavigationItem = { href: string; label: Extract<UiKey, `ui.nav.${string}`>; icon: LucideIcon };

/**
 * The places of the menu. An item is added here together with its page, never before it, so every
 * link works. DESIGN section 3 has the final list and its groups.
 */
export const navigation: readonly NavigationItem[] = [
  { href: '/', label: 'ui.nav.today', icon: House },
];
