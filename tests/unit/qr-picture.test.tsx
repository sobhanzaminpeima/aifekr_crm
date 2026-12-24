import decodeQR from 'qr/decode.js';
import { renderToStaticMarkup } from 'react-dom/server';
import { expect, it } from 'vitest';
import { QrPicture } from '@/components/ui/qr-picture';
import { authenticatorAddress, newAuthenticatorSecret } from '@/lib/credentials';

const SCALE = 4;

/** Paints the bars of the SVG as a camera would see them. */
function photo(svg: string) {
  const size = Number(/viewBox="0 0 (\d+)/.exec(svg)![1]);
  const side = size * SCALE;
  const data = new Uint8Array(side * side * 4).fill(255);
  for (const [, x, y, length] of svg.matchAll(/M(\d+) (\d+)h(\d+)v1h-\3z/g)) {
    for (let row = Number(y) * SCALE; row < (Number(y) + 1) * SCALE; row++) {
      const start = (row * side + Number(x) * SCALE) * 4;
      for (let i = start; i < start + Number(length) * SCALE * 4; i++) {
        if (i % 4 !== 3) data[i] = 0;
      }
    }
  }
  return { width: side, height: side, data };
}

it('a camera reads exactly the address of the key', () => {
  const text = authenticatorAddress({
    secret: newAuthenticatorSecret(),
    issuer: 'AI فکر CRM',
    account: '+12025550100',
  });
  const svg = renderToStaticMarkup(<QrPicture text={text} label="تصویر کلید" />);
  expect(decodeQR(photo(svg), { effort: 9, timeLimit: 5000 })).toBe(text);
  // Dark on a white field in both themes, with a name, and nothing that the CSP refuses.
  expect(svg).toContain('role="img" aria-label="تصویر کلید"');
  expect(svg).toContain('fill="white"');
  expect(svg).not.toContain('style=');
  // The key is never in the text of the picture.
  expect(svg).not.toContain('otpauth');
});
