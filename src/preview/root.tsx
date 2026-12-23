'use client';

import type { ReactNode } from 'react';
import type { Theme } from '@/lib/preferences';
import { BrandProvider } from './brand';
import { ThemeProvider } from './theme';
import { WorkProvider } from './work';

/** What stays while going from one prototype to another: the theme, the brand and the work done. */
export const PreviewRoot = ({ theme, children }: { theme: Theme; children: ReactNode }) => (
  <ThemeProvider theme={theme}>
    <BrandProvider>
      <WorkProvider>{children}</WorkProvider>
    </BrandProvider>
  </ThemeProvider>
);
