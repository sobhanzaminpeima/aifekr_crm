'use client';

import { CSPProvider } from '@base-ui/react/csp-provider';
import { DirectionProvider } from '@base-ui/react/direction-provider';
import { createContext, useContext, useMemo, type ReactNode } from 'react';
import { directionOf, type Locale } from './locale';
import { createTranslate, type UiKey, type UiTranslate } from './translate';

const TranslateContext = createContext<UiTranslate | null>(null);

type LocaleProviderProps = { locale: Locale; ui: object; nonce?: string; children: ReactNode };

/** Gives the "ui" texts, the direction and the nonce of the page to the components. */
export function LocaleProvider({ locale, ui, nonce, children }: LocaleProviderProps) {
  const t = useMemo(() => createTranslate<UiKey>(locale, { ui }), [locale, ui]);
  return (
    <CSPProvider nonce={nonce}>
      <DirectionProvider direction={directionOf(locale)}>
        <TranslateContext value={t}>{children}</TranslateContext>
      </DirectionProvider>
    </CSPProvider>
  );
}

/** The "ui" texts in client components. Other texts come as props from a server component. */
export function useT(): UiTranslate {
  const t = useContext(TranslateContext);
  if (!t) throw new Error('useT() needs LocaleProvider');
  return t;
}
