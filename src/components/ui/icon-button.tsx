'use client';

import type { ComponentProps, ReactNode } from 'react';
import { Button } from './button';
import { cx } from './cx';
import { Tooltip } from './tooltip';

type IconButtonProps = Omit<ComponentProps<typeof Button>, 'children' | 'aria-label'> & {
  /** The accessible name, also shown as the tooltip. */
  label: string;
  icon: ReactNode;
};

export function IconButton({
  label,
  icon,
  className,
  variant = 'quiet',
  ...rest
}: IconButtonProps) {
  return (
    <Tooltip text={label}>
      <Button
        {...rest}
        variant={variant}
        aria-label={label}
        className={cx('size-control shrink-0 px-0', className)}
      >
        {icon}
      </Button>
    </Tooltip>
  );
}
