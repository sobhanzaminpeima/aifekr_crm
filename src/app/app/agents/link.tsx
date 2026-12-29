'use client';
import { useState, useTransition } from 'react';
import { linkBot } from './actions';
export function BotLink({
  businessId,
  id,
  title,
  help,
  error,
}: {
  businessId: string;
  id: string;
  title: string;
  help: string;
  error: string;
}) {
  const [pending, start] = useTransition();
  const [result, set] = useState<string | null>('');
  return (
    <details>
      <summary className="min-h-control cursor-pointer">{title}</summary>
      <p>{help}</p>
      <button
        type="button"
        className="min-h-control underline"
        disabled={pending}
        onClick={() =>
          start(async () => {
            set('');
            try {
              set(await linkBot(businessId, id));
            } catch {
              set(null);
            }
          })
        }
      >
        {title}
      </button>
      <div role="status">
        {result === null
          ? error
          : result && (
              <code dir="ltr" className="break-all select-all">
                {'/start ' + result}
              </code>
            )}
      </div>
    </details>
  );
}
