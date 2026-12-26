'use client';

import { useState } from 'react';
import { useInvoiceT } from '@/components/shell/invoice-texts';
import { Button } from '@/components/ui/button';
import { MoneyField } from '@/components/ui/money-field';
import { useToast } from '@/components/ui/toast';
import { useAct } from '@/components/ui/use-act';
import type { CurrencyCode } from '@/lib/money';
import type { LinkAnswer } from './actions';

type PayLinkProps = {
  id: string;
  version: number;
  currency: CurrencyCode;
  /** An order is always paid whole. */
  whole: boolean;
  create: (data: FormData) => Promise<LinkAnswer>;
};

/** Makes an address where the customer can pay, and shows it once. */
export function PayLink({ id, version, currency, whole, create }: PayLinkProps) {
  const t = useInvoiceT();
  const toast = useToast();
  const { act, busy, problem } = useAct();
  const [made, setMade] = useState<{ url: string; amount: string }>();
  return (
    <form
      className="grid max-w-xl gap-4"
      method="post"
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        const data = new FormData(event.currentTarget);
        act(async () => {
          const answer = await create(data);
          if ('message' in answer) return answer.message;
          setMade(answer);
        });
      }}
    >
      <p className="text-sm text-secondary">{t('invoice.link.text')}</p>
      <input type="hidden" name="id" value={id} />
      <input type="hidden" name="version" value={version} />
      {!whole && (
        <MoneyField
          name="amount"
          label={t('invoice.link.amount')}
          hint={t('invoice.link.amountHint')}
          currency={currency}
        />
      )}
      <div>
        <Button type="submit" variant={made ? 'secondary' : 'primary'} busy={busy}>
          {t('invoice.link.make')}
        </Button>
      </div>
      <p role="alert" className="text-sm text-danger empty:hidden">
        {problem}
      </p>
      <div role="status" className="empty:hidden">
        {made && (
          <div className="grid gap-3 rounded-md bg-success-soft p-4">
            <p className="font-medium">{t('invoice.link.ready', { amount: made.amount })}</p>
            <p dir="ltr" className="text-sm break-all select-all">
              {made.url}
            </p>
            <p className="text-sm">{t('invoice.link.once')}</p>
            <div>
              <Button
                onClick={() => {
                  void navigator.clipboard.writeText(made.url).then(
                    () => toast({ text: t('invoice.link.copied') }),
                    // Not allowed by the browser: the address is on the page.
                    () => undefined,
                  );
                }}
              >
                {t('invoice.link.copy')}
              </Button>
            </div>
          </div>
        )}
      </div>
    </form>
  );
}
