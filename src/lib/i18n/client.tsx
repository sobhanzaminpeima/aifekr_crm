'use client';

import { DirectionProvider } from '@base-ui/react/direction-provider';
import { createContext, useContext, useMemo, type ReactNode } from 'react';
import { directionOf, type Locale } from './locale';
import { createTranslate, type UiKey, type UiTranslate } from './translate';

const TranslateContext = createContext<UiTranslate | null>(null);

/** Gives the "ui" texts of one language to the components in the browser. */
export function LocaleProvider(props: { locale: Locale; ui: object; children: ReactNode }) {
  const { locale, ui, children } = props;
  const t = useMemo(() => createTranslate<UiKey>(locale, { ui }), [locale, ui]);
  return (
    <DirectionProvider direction={directionOf(locale)}>
      <TranslateContext value={t}>{children}</TranslateContext>
    </DirectionProvider>
  );
}

/** The "ui" texts in client components. Other texts come as props from a server component. */
export function useT(): UiTranslate {
  const t = useContext(TranslateContext);
  if (!t) throw new Error('useT() needs LocaleProvider');
  return t;
}
