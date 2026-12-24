'use client';

import { Monitor, Moon, Sun } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { useT } from '@/lib/i18n/client';
import { savePreference, type Theme } from '@/lib/preferences';
import { Segments } from './segments';

export function ThemeSwitch({ theme }: { theme: Theme }) {
  const t = useT();
  // A drawer that opens later shows what has been chosen since the page came from the server.
  const [now] = useState(() =>
    typeof document === 'undefined'
      ? theme
      : ((document.documentElement.dataset.theme as Theme | undefined) ?? theme),
  );
  return (
    <Segments
      label={t('ui.theme.label')}
      value={now}
      options={[
        { value: 'light', label: t('ui.theme.light'), icon: <Sun aria-hidden /> },
        { value: 'dark', label: t('ui.theme.dark'), icon: <Moon aria-hidden /> },
        { value: 'system', label: t('ui.theme.system'), icon: <Monitor aria-hidden /> },
      ]}
      onChange={(value) => {
        document.documentElement.dataset.theme = value;
        savePreference('theme', value);
      }}
    />
  );
}

export function LanguageSwitch() {
  const t = useT();
  const router = useRouter();
  return (
    <Segments
      label={t('ui.language.label')}
      value={t.locale}
      options={[
        { value: 'fa', label: t('ui.language.fa') },
        { value: 'en', label: t('ui.language.en') },
      ]}
      onChange={(value) => {
        savePreference('locale', value);
        router.refresh();
      }}
    />
  );
}
