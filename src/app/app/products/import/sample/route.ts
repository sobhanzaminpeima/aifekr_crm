import { requireMember } from '@/lib/accounts/server';
import { isForPilot } from '@/lib/developer';
import { getT } from '@/lib/i18n/server';
import { createBook } from '@/lib/pilot/sheets';

/** A small Excel file with the columns that the import knows by itself. */
export async function GET() {
  if (!isForPilot()) return new Response(null, { status: 404 });
  await requireMember();
  const t = await getT();
  const field = (name: 'name' | 'sku' | 'price' | 'stock' | 'category') =>
    t(`shop.import.fields.${name}`);
  const price = `${field('price')} (${t('shop.import.toman')})`;
  const [colour, size] = [t('shop.optionExample0'), t('shop.optionExample1')];
  const row = (sku: string, one: string, two: string, stock: number) => ({
    [field('name')]: t('shop.import.sampleName'),
    [field('sku')]: sku,
    [colour]: one,
    [size]: two,
    [price]: 1_250_000,
    [field('stock')]: stock,
    [field('category')]: t('shop.import.sampleCategory'),
  });
  const pieces: Uint8Array[] = [];
  const book = createBook((piece) => pieces.push(piece));
  const sheet = book.sheet(t('shop.products'));
  const [cream, black] = [t('shop.import.sampleColour0'), t('shop.import.sampleColour1')];
  sheet.add([
    row('SAMPLE-1', cream, '38', 4),
    row('SAMPLE-2', cream, '40', 2),
    row('SAMPLE-3', black, '38', 5),
  ]);
  sheet.end();
  await book.end();
  return new Response(Buffer.concat(pieces), {
    headers: {
      'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      'Content-Disposition': 'attachment; filename="products-sample.xlsx"',
      'Cache-Control': 'private, no-store',
      'X-Content-Type-Options': 'nosniff',
    },
  });
}
