'use client';

import { Moon, Sun } from 'lucide-react';
import { createContext, useContext, useState, type ReactNode } from 'react';
import { savePreference, type Theme } from '@/lib/preferences';
import { words } from '@/messages/preview';

const ThemeContext = createContext<{ dark: boolean; change: () => void } | null>(null);

export function ThemeProvider({ theme, children }: { theme: Theme; children: ReactNode }) {
  const [dark, setDark] = useState(theme === 'dark');
  function change() {
    const next = dark ? 'light' : 'dark';
    document.documentElement.dataset.theme = next;
    savePreference('theme', next);
    setDark(!dark);
  }
  return <ThemeContext value={{ dark, change }}>{children}</ThemeContext>;
}

/** Light or dark, for all prototypes together. */
export function ThemeButton({ className }: { className?: string }) {
  const { dark, change } = useContext(ThemeContext)!;
  const label = dark ? words.bar.toLight : words.bar.toDark;
  const Icon = dark ? Sun : Moon;
  return (
    <button type="button" onClick={change} aria-label={label} title={label} className={className}>
      <Icon aria-hidden className="size-5" />
    </button>
  );
}
