import { expect, it } from 'vitest';
import { readCards, type CardOptions } from '@/lib/import';
import { all, fixture, pieces, utf8 } from './help';

const options: CardOptions = { rules: { today: '2026-12-23', future: false } };
const read = (bytes: Uint8Array, more: Partial<CardOptions> = {}, size = 11) =>
  all(readCards(pieces(bytes, size), { ...options, ...more }));
const card = (...lines: string[]) => utf8(['BEGIN:VCARD', ...lines, 'END:VCARD', ''].join('\r\n'));

it('reads a phone export with three versions, and a broken card does not stop it', async () => {
  for (const size of [1, 11, 100_000]) {
    const items = await read(fixture('phone-contacts.vcf'), {}, size);
    expect(items).toEqual([
      {
        kind: 'card',
        row: 1,
        version: '2.1',
        fullName: 'سارا نمونه',
        firstName: 'سارا',
        lastName: 'نمونه',
        company: null,
        jobTitle: null,
        phones: [
          { e164: '+989121234567', kind: 'mobile', types: ['cell'] },
          { e164: '+982188776655', kind: 'landline', types: ['work'] },
        ],
        emails: [],
        tags: [],
        birthday: null,
        note: null,
        problems: [],
      },
      { kind: 'refused', row: 2, reason: 'card_open' },
      {
        kind: 'card',
        row: 3,
        version: '3.0',
        fullName: 'Ali Reza Azmayeshi',
        firstName: 'Ali Reza',
        lastName: 'Azmayeshi',
        company: 'Sample, Trading Co. - Sales',
        jobTitle: 'Manager',
        phones: [{ e164: '+989121234568', kind: 'mobile', types: ['cell', 'voice'] }],
        emails: ['ali@example.com', 'info@example.com'],
        tags: ['vip', 'partner'],
        birthday: null,
        note: 'first line\nsecond line',
        problems: [
          { row: 3, column: null, reason: 'phone_scientific' },
          { row: 3, column: null, reason: 'date_without_year' },
        ],
      },
      expect.objectContaining({
        row: 4,
        version: '4.0',
        fullName: 'Mina Sample',
        phones: [{ e164: '+989121234569', kind: 'mobile', types: ['voice', 'cell'] }],
        birthday: '1991-05-21',
        problems: [{ row: 4, column: null, reason: 'card_line' }],
      }),
      { kind: 'refused', row: 5, reason: 'no_identity' },
    ]);
  }
});

it('puts the preferred number first and keeps one of two equal ones', async () => {
  const [found] = await read(
    card('TEL:021-88776655', 'TEL;TYPE=pref:09121234567', 'TEL:+989121234567'),
  );
  expect(found).toMatchObject({
    phones: [{ e164: '+989121234567' }, { e164: '+982188776655' }],
  });
});

it.each([
  ['BDAY:1370-02-31', '1991-05-21'],
  ['BDAY:1991-05-21T00:00:00Z', '1991-05-21'],
  ['BDAY;VALUE=date:19910521', '1991-05-21'],
])('reads %s', async (line, birthday) =>
  expect(await read(card('FN:Sara', line))).toMatchObject([{ birthday, problems: [] }]),
);

it.each([
  ['BDAY:--0521', 'date_without_year'],
  ['BDAY:03/04/05', 'date_unclear'],
  ['BDAY:19911341', 'date_no_such_day'],
  ['TEL:021-88776655 ext 12', 'phone_extension'],
  ['EMAIL:nobody', 'email_invalid'],
  ['NOTE;ENCODING=QUOTED-PRINTABLE;CHARSET=X-NONE:=41', 'card_encoding'],
  ['NOTE;BASE64:QQ==', 'card_encoding'],
  ['ORG:????', 'bad_characters'],
])('reports %s as %s and keeps the card', async (line, reason) =>
  expect(await read(card('FN:Sara', line))).toMatchObject([
    { fullName: 'Sara', problems: [{ row: 1, reason }] },
  ]),
);

it('has limits, and pictures do not count for one card', async () => {
  const photo = `PHOTO;ENCODING=b:${'A'.repeat(500_000)}`;
  const folded = Array.from({ length: 5000 }, () => ` ${'B'.repeat(70)}`);
  const good = card('FN:Sara', photo, 'LOGO;ENCODING=b:AAAA', ...folded, 'TEL:09121234567');
  expect(await read(good, {}, 65_536)).toMatchObject([
    { fullName: 'Sara', phones: [{ e164: '+989121234567' }], problems: [] },
  ]);

  const large = card('FN:Sara', ...Array.from({ length: 400 }, () => `X-A:${'c'.repeat(600)}`));
  expect(await read(Buffer.concat([large, card('FN:Ali')]), {}, 65_536)).toMatchObject([
    { kind: 'refused', row: 1, reason: 'card_too_large' },
    { row: 2, fullName: 'Ali' },
  ]);
  const many = Buffer.concat([card('FN:A'), card('FN:B'), card('FN:C')]);
  expect((await read(many, { limits: { cards: 2 } })).at(-1)).toEqual({
    kind: 'stopped',
    row: 2,
    reason: 'too_many_rows',
  });
});

it('says when the file has no cards or an unfinished one', async () => {
  expect(await read(utf8('name,phone\n'))).toEqual([
    { kind: 'stopped', row: 0, reason: 'no_cards' },
  ]);
  expect(await read(utf8('BEGIN:VCARD\nFN:Sara'))).toEqual([
    { kind: 'refused', row: 1, reason: 'card_open' },
  ]);
});
