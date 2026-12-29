import type { ReactNode } from 'react';
import { ToastProvider } from '@/components/ui/toast';
import { cx } from '@/components/ui/cx';
import type { UiTranslate } from '@/lib/i18n/translate';
import type { Preferences } from '@/lib/preferences';
import { BottomBar } from './bottom-bar';
import type { NavGroup } from './navigation';
import { OfflineLine } from './offline-line';
import { SideMenu, type Place } from './side-menu';
import { SkipLink } from './skip-link';

export type Area = 'business' | 'admin' | 'partner';

type WorkFrameProps = {
  t: UiTranslate;
  area: Area;
  place: Place;
  groups: readonly NavGroup[];
  preferences: Pick<Preferences, 'menu' | 'theme'>;
  /** The <CommandBox>. */
  command?: ReactNode;
  /** The menu of the person who is signed in. */
  tools?: ReactNode;
  /** A line above the content that stays, for example during support access. */
  banner?: ReactNode;
  /** The page fills the window and scrolls inside its own columns, as messages do. */
  fill?: boolean;
  /** The page takes the whole width of the frame, as a board with many columns does. */
  wide?: boolean;
  /** The visitor may change the language. Off where the content has only one. */
  languages?: boolean;
  children: ReactNode;
};

const bars: Record<Exclude<Area, 'business'>, string> = {
  admin: 'bg-primary text-surface-1',
  partner: 'bg-action text-on-action',
};

/**
 * The frame of the three areas for work: one white page, much space, a menu of words. `/admin` and
 * `/partner` have a coloured bar at the top that a business never has, so nobody mistakes where they
 * are. The bar of the partner has the colour of the reseller, see <BrandStyle>.
 */
export function WorkFrame(props: WorkFrameProps) {
  const { t, area, place, groups, preferences, command, tools, banner, fill, wide, children } =
    props;
  const { languages = true } = props;
  const width = !fill && !wide && (area === 'business' ? 'max-w-6xl' : 'max-w-7xl');
  const side = wide ? 'lg:px-6' : 'lg:px-12';
  return (
    <ToastProvider>
      <div
        className={cx(
          'min-h-dvh bg-surface-1 max-lg:[--frame-bottom:calc(3.75rem+env(safe-area-inset-bottom))]',
          area !== 'business' && '[--frame-top:3rem]',
        )}
      >
        <SkipLink />
        {area !== 'business' && (
          <section
            data-area={area}
            aria-label={t(`ui.frame.${area}`)}
            className={cx(
              'sticky top-0 z-30 flex h-12 items-center gap-2 px-4 text-sm lg:px-8',
              bars[area],
            )}
          >
            <strong className="shrink-0 font-bold">{t(`ui.frame.${area}`)}</strong>
            {/* On a wide window the name stands in the menu, right below this bar. */}
            <span aria-hidden className="lg:hidden">
              ·
            </span>
            <span className="truncate lg:hidden">{place.name}</span>
          </section>
        )}
        <div className="lg:flex">
          <SideMenu place={place} groups={groups} preferences={preferences} languages={languages} />
          <div
            className={cx(
              'flex min-w-0 grow flex-col',
              fill &&
                'pb-(--frame-bottom) tall:h-[calc(100dvh-var(--frame-top)-var(--frame-bottom))] tall:pb-0',
            )}
          >
            <header className="@container shrink-0 print:hidden">
              <OfflineLine />
              {banner}
              <div
                className={cx(
                  'mx-auto flex min-h-14 w-full items-center gap-3 border-b border-border px-4 py-1 lg:border-b-0 lg:pt-4',
                  side,
                  width,
                  !command && !tools && (area === 'business' ? 'lg:hidden' : 'hidden'),
                )}
              >
                <p
                  className={cx(
                    'min-w-0 grow leading-title lg:hidden',
                    area !== 'business' && 'hidden',
                  )}
                >
                  <strong className="block truncate font-bold">{place.name}</strong>
                  {place.detail && (
                    <span className="block truncate text-xs text-secondary">{place.detail}</span>
                  )}
                </p>
                {command && <div className="shrink-0 lg:w-96">{command}</div>}
                {tools && <div className="flex shrink-0 items-center lg:ms-auto">{tools}</div>}
              </div>
            </header>
            <main
              id="content"
              tabIndex={-1}
              className={cx(
                'w-full min-w-0 outline-none',
                fill
                  ? 'flex min-h-0 grow flex-col [--frame-bottom:0px]'
                  : cx('mx-auto px-4 pt-6 pb-[calc(var(--frame-bottom)+3rem)] lg:pt-8', side),
                width,
                'print:max-w-none print:p-0',
              )}
            >
              {children}
            </main>
          </div>
        </div>
        <BottomBar
          groups={groups}
          home={place.href}
          theme={preferences.theme}
          languages={languages}
        />
      </div>
    </ToastProvider>
  );
}
