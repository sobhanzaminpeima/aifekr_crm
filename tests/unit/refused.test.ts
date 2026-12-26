import { expect, it } from 'vitest';
import { createLogger } from '@/lib/log';
import { logRefusal } from '@/lib/log/refused';

it('writes who was refused what, by ids only', () => {
  const lines: string[] = [];
  const log = createLogger('info', { write: (line) => void lines.push(line) });
  logRefusal({ action: 'data.export', actor: { type: 'user', id: 'u1' }, businessId: 'b1' }, log);
  expect(lines.map((line) => JSON.parse(line) as object)).toMatchObject([
    {
      level: 'warn',
      msg: 'access refused',
      action: 'data.export',
      actorType: 'user',
      actorId: 'u1',
      businessId: 'b1',
    },
  ]);
});
