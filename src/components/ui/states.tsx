import { CircleAlert, Inbox, Lock } from 'lucide-react';
import type { ReactNode } from 'react';
import type { UiTranslate } from '@/lib/i18n/translate';

type StateProps = {
  title: string;
  text: string;
  /** What to do now: a button or a link. */
  action?: ReactNode;
  /** 1 when the state is the whole page. */
  level?: 1 | 2;
};

function State({ icon, title, text, action, level = 2 }: StateProps & { icon: ReactNode }) {
  const Title = level === 1 ? 'h1' : 'h2';
  return (
    <div className="mx-auto grid max-w-md justify-items-center gap-3 px-4 py-10 text-center [&>svg]:size-8">
      {icon}
      <Title className="text-lg">{title}</Title>
      <p className="text-sm text-secondary">{text}</p>
      {action && <div className="mt-2 flex flex-wrap justify-center gap-3">{action}</div>}
    </div>
  );
}

/** Nothing here yet: say it, and offer the first step. */
export const EmptyState = (props: StateProps) => (
  <State {...props} icon={<Inbox aria-hidden className="text-muted" />} />
);

/** Something did not work: say what and why in plain words, and how to continue. */
export const ErrorState = (props: StateProps) => (
  <State {...props} icon={<CircleAlert aria-hidden className="text-danger" />} />
);

type NoPermissionProps = Pick<StateProps, 'action' | 'level'> & {
  t: UiTranslate;
  /** Whom to ask, when it is not the manager of a business. */
  text?: string;
};

export const NoPermissionState = (props: NoPermissionProps) => (
  <State
    title={props.t('ui.noPermission.title')}
    text={props.text ?? props.t('ui.noPermission.text')}
    action={props.action}
    level={props.level}
    icon={<Lock aria-hidden className="text-muted" />}
  />
);
