import type { ReactNode } from 'react';
import type { Theme } from '@/lib/preferences';
import { OfflineLine } from './offline-line';
import { SkipLink } from './skip-link';
import { LanguageSwitch, ThemeSwitch } from './switches';

type StartFrameProps = {
  /** The product, or the brand of the reseller with <BrandStyle>. */
  brand: string;
  theme: Theme;
  /** A line above everything. */
  banner?: ReactNode;
  /** The visitor may change the language. Off where the content has only one. */
  languages?: boolean;
  children: ReactNode;
};

/** The frame before somebody has a business: sign-in and the first questions. One narrow column. */
export function StartFrame({ brand, theme, banner, languages = true, children }: StartFrameProps) {
  return (
    <div className="flex min-h-dvh flex-col bg-surface-1">
      <SkipLink />
      {banner}
      <OfflineLine />
      <header className="mx-auto w-full max-w-xl px-4 pt-6 lg:pt-12">
        <p className="text-md font-bold">{brand}</p>
      </header>
      <main
        id="content"
        tabIndex={-1}
        className="mx-auto w-full max-w-xl grow px-4 py-8 outline-none lg:py-10"
      >
        {children}
      </main>
      <footer className="mx-auto flex w-full max-w-xl flex-wrap gap-3 px-4 pb-6">
        {languages && <LanguageSwitch />}
        <ThemeSwitch theme={theme} />
      </footer>
    </div>
  );
}
