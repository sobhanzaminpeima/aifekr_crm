import type { Translate } from '@/lib/i18n/translate';
import type { BusinessPage } from '@/lib/platform/business/look';
import type { StaffSession } from '@/lib/platform/session';

/** What every part of the page of one business gets. */
export type PartProps = {
  t: Translate;
  staff: StaffSession;
  /** The address of the page. */
  here: string;
  found: BusinessPage;
};
