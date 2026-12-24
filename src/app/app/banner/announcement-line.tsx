import { Info, TriangleAlert, Wrench } from 'lucide-react';
import type { ReactNode } from 'react';
import { cx } from '@/components/ui/cx';
import type { AnnouncementKind } from '@/lib/db';

const LOOKS: Record<AnnouncementKind, { icon: ReactNode; colours: string }> = {
  important: { icon: <TriangleAlert aria-hidden />, colours: 'bg-danger-soft [&>svg]:text-danger' },
  maintenance: { icon: <Wrench aria-hidden />, colours: 'bg-warning-soft [&>svg]:text-warning' },
  news: { icon: <Info aria-hidden />, colours: 'bg-info-soft [&>svg]:text-info' },
};

type AnnouncementLineProps = {
  kind: AnnouncementKind;
  title: string;
  text: string;
  /** How to reach us. */
  contact?: ReactNode;
  action?: ReactNode;
};

/** One announcement, as a business sees it. /admin shows the same as a preview. */
export function AnnouncementLine({ kind, title, text, contact, action }: AnnouncementLineProps) {
  const { icon, colours } = LOOKS[kind];
  return (
    <div
      className={cx(
        'flex flex-wrap items-start gap-x-3 gap-y-1 border-b border-border px-4 py-1 text-sm lg:px-12 [&>svg]:mt-1.5 [&>svg]:size-5 [&>svg]:shrink-0',
        colours,
      )}
    >
      {icon}
      <div className="min-w-0 grow basis-48 py-1 wrap-anywhere">
        <p className="font-medium">{title}</p>
        <p className="whitespace-pre-line">{text}</p>
        {contact}
      </div>
      {action}
    </div>
  );
}
