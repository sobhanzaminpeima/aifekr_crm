'use client';

import { useId, useSyncExternalStore } from 'react';
import { cx } from '@/components/ui/cx';
import { Ltr } from '@/components/ui/values';
import { contrast } from '@/lib/brand/oklch';
import { formatNumber } from '@/lib/text/digits';
import { design } from '@/messages/preview';
import { fa } from '../../business/data';
import { fill } from '../../parts/text';

const text = design.colours;

/** The theme changes on <html>, by any switch of the page or by the device. */
function onTheme(changed: () => void) {
  const observer = new MutationObserver(changed);
  observer.observe(document.documentElement, { attributeFilter: ['data-theme'] });
  const device = matchMedia('(prefers-color-scheme: dark)');
  device.addEventListener('change', changed);
  return () => {
    observer.disconnect();
    device.removeEventListener('change', changed);
  };
}

/** "rgb(174, 61, 9)" → "#ae3d09" */
const hexOf = (colour: string): string =>
  `#${(colour.match(/\d+/g) ?? [])
    .slice(0, 3)
    .map((part) => Number(part).toString(16).padStart(2, '0'))
    .join('')}`;

/** The two colours that the browser really shows, so this page cannot be out of date. */
const useShown = (id: string): string =>
  useSyncExternalStore(
    onTheme,
    () => {
      const element = document.getElementById(id);
      if (!element) return '';
      const { color, backgroundColor } = getComputedStyle(element);
      return `${hexOf(color)} ${hexOf(backgroundColor)}`;
    },
    () => '',
  );

/** One pair of text and ground, with its value and its contrast. */
export function Tone({ name, className, by }: { name: string; className: string; by?: 'text' }) {
  const id = useId();
  const [front, ground] = useShown(id).split(' ');
  return (
    <li
      id={id}
      className={cx('grid min-h-24 content-between gap-2 rounded-md p-3 text-sm', className)}
    >
      <span className="font-medium">{name}</span>
      {front && ground && (
        <span className="flex flex-wrap justify-between gap-x-3">
          <Ltr>{by === 'text' ? front : ground}</Ltr>
          <span>
            {fill(text.contrast, fa, {
              ratio: formatNumber(Math.floor(contrast(front, ground) * 10) / 10, 'fa'),
            })}
          </span>
        </span>
      )}
    </li>
  );
}
