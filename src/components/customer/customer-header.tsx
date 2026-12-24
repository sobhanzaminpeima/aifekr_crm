'use client';

import { EllipsisVertical } from 'lucide-react';
import type { ReactNode } from 'react';
import { Badge } from '@/components/ui/badge';
import { IconButton } from '@/components/ui/icon-button';
import { Menu, type MenuItem } from '@/components/ui/menu';
import { Skeleton } from '@/components/ui/skeleton';
import { MixedText } from '@/components/ui/values';
import { WithState, type LoadState } from '@/components/ui/with-state';
import { useT } from '@/lib/i18n/client';

type CustomerHeaderProps = {
  name: string;
  level?: 1 | 2;
  /** The way back to the list, on a phone. */
  back?: ReactNode;
  /** Short words beside the name, such as «عمده» or «ناراضی». */
  tags?: readonly { label: string; tone?: 'neutral' | 'warning' | 'success' }[];
  /** Phone, city, channel: a few facts in one line. */
  facts?: readonly { label: string; value: ReactNode }[];
  next?: { text: string; when?: ReactNode; late?: boolean };
  /** The main action of this moment, one filled button, and at most one more. */
  actions?: ReactNode;
  menu?: readonly MenuItem[];
  state?: LoadState;
};

/** The head of the page of a customer: who it is, and what comes next. */
export function CustomerHeader(props: CustomerHeaderProps) {
  const { name, level = 1, back, tags, facts, next, actions, menu, state } = props;
  const t = useT();
  const Title = level === 1 ? 'h1' : 'h2';
  return (
    <WithState
      t={t}
      state={state}
      loading={
        <>
          <Skeleton className="h-8 w-1/2" />
          <Skeleton className="h-4 w-3/4" />
          <Skeleton className="h-16 w-full" />
        </>
      }
    >
      <header className="@container">
        <div className="grid gap-5">
          <div className="flex items-start gap-2">
            {back}
            <div className="grid min-w-0 grow gap-2">
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                <Title className="min-w-0 text-xl @2xl:text-2xl">{name}</Title>
                {tags?.map((tag) => (
                  <Badge key={tag.label} tone={tag.tone}>
                    {tag.label}
                  </Badge>
                ))}
              </div>
              {facts && facts.length > 0 && (
                <dl className="flex flex-wrap gap-x-5 gap-y-1 text-sm">
                  {facts.map(({ label, value }) => (
                    <div key={label} className="flex min-w-0 flex-wrap gap-x-1.5">
                      <dt className="text-secondary">{label}:</dt>
                      <dd className="min-w-0">{value}</dd>
                    </div>
                  ))}
                </dl>
              )}
            </div>
            {menu && menu.length > 0 && (
              <Menu
                items={menu}
                trigger={
                  <IconButton
                    label={t('ui.customer.more', { name })}
                    icon={<EllipsisVertical aria-hidden />}
                  />
                }
              />
            )}
          </div>
          <div className="flex flex-col gap-4 border-y border-border py-4 @2xl:flex-row @2xl:items-center">
            <div className="min-w-0 grow">
              <p className="text-sm text-secondary">{t('ui.customer.next')}</p>
              {next ? (
                <p className="flex flex-wrap items-center gap-x-2 gap-y-1">
                  <strong className="font-medium">
                    <MixedText>{next.text}</MixedText>
                  </strong>
                  {next.when && <span className="text-sm text-secondary">{next.when}</span>}
                  {next.late && <Badge tone="warning">{t('ui.customer.late')}</Badge>}
                </p>
              ) : (
                <p>{t('ui.customer.noNext')}</p>
              )}
            </div>
            {actions && <div className="flex shrink-0 flex-wrap gap-2">{actions}</div>}
          </div>
        </div>
      </header>
    </WithState>
  );
}
