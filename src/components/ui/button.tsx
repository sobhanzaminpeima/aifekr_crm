import { LoaderCircle } from 'lucide-react';
import NextLink from 'next/link';
import type { ComponentProps } from 'react';
import { cx } from './cx';

/** One `primary` per area. `danger` only for something that is really lost or dangerous. */
export type ButtonVariant = 'primary' | 'secondary' | 'quiet' | 'danger';

const variants: Record<ButtonVariant, string> = {
  primary:
    'bg-action text-on-action not-disabled:hover:bg-action-hover not-disabled:active:bg-action-hover',
  secondary:
    'border border-field-border bg-surface-1 not-disabled:hover:bg-surface-2 not-disabled:active:bg-surface-3',
  quiet:
    'text-secondary not-disabled:hover:bg-surface-2 not-disabled:hover:text-primary not-disabled:active:bg-surface-3',
  danger: 'bg-danger text-on-danger not-disabled:hover:underline',
};

export const buttonClass = (variant: ButtonVariant, className?: string, large = false): string =>
  cx(
    'inline-flex items-center justify-center gap-2 rounded-md px-4 py-2',
    large ? 'min-h-16 text-lg' : 'min-h-control text-sm',
    'text-center font-medium wrap-normal transition-colors',
    'disabled:bg-surface-3 disabled:text-muted aria-disabled:cursor-not-allowed',
    '[&_svg]:size-5 [&_svg]:shrink-0',
    variants[variant],
    className,
  );

type ButtonProps = ComponentProps<'button'> & {
  variant?: ButtonVariant;
  /** Only for work done standing, such as the till. */
  large?: boolean;
  /** Shows that the work runs. The button keeps the focus; the caller ignores more clicks. */
  busy?: boolean;
};

export function Button(props: ButtonProps) {
  const {
    variant = 'secondary',
    large,
    busy,
    className,
    children,
    type = 'button',
    ...rest
  } = props;
  return (
    <button
      {...rest}
      type={type}
      aria-disabled={busy || rest['aria-disabled']}
      aria-busy={busy || undefined}
      className={buttonClass(variant, className, large)}
    >
      {busy && <LoaderCircle aria-hidden className="animate-spin motion-reduce:animate-none" />}
      {children}
    </button>
  );
}

/** Looks like a button and goes to another page. */
export function ButtonLink(props: ComponentProps<typeof NextLink> & { variant?: ButtonVariant }) {
  const { variant = 'secondary', className, ...rest } = props;
  return <NextLink {...rest} className={buttonClass(variant, className)} />;
}

/**
 * Looks like ButtonLink, but loads a new document. For the way between two frames: the browser keeps
 * the frame of a page that it fetched before, and would show it around the next one.
 */
export function FrameLink({ className, ...rest }: ComponentProps<'a'> & { href: string }) {
  return <a {...rest} className={buttonClass('secondary', className)} />;
}

export function TextLink({ className, ...rest }: ComponentProps<typeof NextLink>) {
  return (
    <NextLink
      {...rest}
      className={cx('font-medium text-accent underline underline-offset-4', className)}
    />
  );
}
