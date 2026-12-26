import { Fragment, type ReactNode } from 'react';
import type { Member } from '@/lib/accounts/server';
import type { Translate } from '@/lib/i18n/translate';
import { ANNOUNCEMENT_BANNERS } from './announcements';
import { PROVIDER_BANNERS } from './provider';
import { SUPPORT_BANNERS } from './support';

/** A line above every page of the business area, or null when there is nothing to say now. */
export type Banner = (member: Member, t: Translate) => Promise<ReactNode>;

/** The most important one first. */
export const BANNERS: readonly Banner[] = [
  ...SUPPORT_BANNERS,
  ...PROVIDER_BANNERS,
  ...ANNOUNCEMENT_BANNERS,
];

export async function bannersFor(member: Member, t: Translate): Promise<ReactNode> {
  const lines = await Promise.all(BANNERS.map((banner) => banner(member, t)));
  return lines.map((line, place) => <Fragment key={place}>{line}</Fragment>);
}
