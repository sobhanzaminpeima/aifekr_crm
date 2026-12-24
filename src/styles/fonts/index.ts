import localFont from 'next/font/local';

/*
 * Vazirmatn (SIL Open Font License 1.1, see OFL.txt), served from our own address. Each file holds
 * all weights between 100 and 900; the design uses 400, 500 and 700.
 */
const arabic = localFont({
  src: './vazirmatn-arabic.woff2',
  weight: '400 700',
  variable: '--font-arabic',
  display: 'swap',
  adjustFontFallback: false,
  declarations: [
    {
      prop: 'unicode-range',
      value: 'U+0600-06FF, U+0750-077F, U+200C-200E, U+2010-2011, U+FB50-FDFF, U+FE70-FEFC',
    },
  ],
});

const latin = localFont({
  src: './vazirmatn-latin.woff2',
  weight: '400 700',
  variable: '--font-latin',
  display: 'swap',
  declarations: [
    {
      prop: 'unicode-range',
      value:
        'U+0000-00FF, U+0131, U+0152-0153, U+2000-200B, U+200F, U+2013-206F, U+20AC, U+2122, U+2190-2193, U+2212',
    },
  ],
});

export const fontVariables = `${arabic.variable} ${latin.variable}`;
