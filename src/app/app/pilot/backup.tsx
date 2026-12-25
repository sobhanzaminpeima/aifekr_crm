'use client';
import { useState, useTransition } from 'react';
import { Button } from '@/components/ui/button';
import { recovery } from './actions';
type Labels = Record<
  | 'createBackup'
  | 'downloadBackup'
  | 'inspectBackup'
  | 'toRestore'
  | 'skipped'
  | 'unchanged'
  | 'restoreNow'
  | 'restored'
  | 'fail',
  string
>;
export function Backup({ id, labels: t }: { id: string; labels: Labels }) {
  const [pending, start] = useTransition();
  const [box, select] = useState('');
  const [result, set] = useState<Awaited<ReturnType<typeof recovery>> | null>();
  function act(request: unknown) {
    start(async () => {
      set(undefined);
      try {
        set(await recovery(id, request));
      } catch {
        set(null);
      }
    });
  }
  return (
    <div className="grid gap-3">
      <Button type="button" disabled={pending} onClick={() => act({ mode: 'create' })}>
        {t.createBackup}
      </Button>
      <label>
        {t.inspectBackup}
        <input
          className="block max-w-full min-h-control"
          type="file"
          disabled={pending}
          onChange={(e) => {
            const file = e.target.files?.[0];
            set(undefined);
            select('');
            if (!file) return;
            if (file.size > 524288) {
              set(null);
              return;
            }
            start(async () => {
              try {
                const box = await file.text();
                select(box);
                set(await recovery(id, { mode: 'inspect', box }));
              } catch {
                set(null);
              }
            });
          }}
        />
      </label>
      <div role="status">
        {result === null && t.fail}
        {result?.mode === 'plan' && (
          <>
            <p>
              {t.toRestore} · {result.count} / {t.skipped} · {result.skipped} / {t.unchanged} ·{' '}
              {result.unchanged}
            </p>
            {!!result.count && (
              <Button
                type="button"
                disabled={pending}
                onClick={() => act({ mode: 'restore', box, digest: result.digest })}
              >
                {t.restoreNow}
              </Button>
            )}
          </>
        )}
        {result && result.mode !== 'plan' && (
          <>
            {result.mode === 'restored' && <p>{t.restored}</p>}
            <Button
              type="button"
              onClick={() => {
                const link = document.createElement('a');
                link.href = URL.createObjectURL(
                  new Blob([result.box], { type: 'application/octet-stream' }),
                );
                link.download = 'customers.crm';
                link.click();
                setTimeout(() => URL.revokeObjectURL(link.href), 30000);
              }}
            >
              {t.downloadBackup}
            </Button>
          </>
        )}
      </div>
    </div>
  );
}
