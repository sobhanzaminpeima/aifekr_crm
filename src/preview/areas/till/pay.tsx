'use client';

import { Banknote, CreditCard } from 'lucide-react';
import { useRef, useState, type ReactNode, type Ref } from 'react';
import { Button } from '@/components/ui/button';
import { Form } from '@/components/ui/form';
import { MoneyField } from '@/components/ui/money-field';
import { Dialog } from '@/components/ui/overlay';
import { Ltr } from '@/components/ui/values';
import { compare, formatMoney, parseMoney, subtract, type Money } from '@/lib/money';
import { localDigits } from '@/lib/text/digits';
import { till } from '@/messages/preview';
import { fa } from '../../business/data';
import { Rich, fill } from '../../parts/text';

const text = till.pay;
const RECEIPT = 'T-';

type PayProps = {
  total: Money;
  offline: boolean;
  receipt: string;
  onPaid: () => void;
  onClose: () => void;
};
type Step = { name: 'choose' | 'card' | 'cash' } | { name: 'done'; change?: Money };

/** Card or cash, then the receipt. The focus is always on what comes next, so Enter is enough. */
export function Pay(props: PayProps) {
  const { offline, onPaid, onClose } = props;
  // The basket is empty after the payment, but the question still shows what was paid.
  const [{ total, receipt }] = useState(props);
  const [step, setStep] = useState<Step>({ name: 'choose' });
  const first = useRef<HTMLButtonElement>(null);
  const done = (change?: Money) => {
    onPaid();
    setStep({ name: 'done', change });
  };
  return (
    <Dialog
      open
      initialFocus={first}
      onOpenChange={(open) => !open && onClose()}
      title={step.name === 'done' ? text.done : text.title}
    >
      {step.name !== 'done' && (
        <p className="text-lg font-bold">
          {fill(text.total, fa, { total: formatMoney(total, fa) })}
        </p>
      )}
      {step.name === 'choose' && (
        <div className="grid gap-3">
          <Way
            ref={offline ? undefined : first}
            icon={<CreditCard aria-hidden />}
            title={text.card}
            detail={offline ? text.cardOffline : text.cardText}
            disabled={offline}
            onClick={() => setStep({ name: 'card' })}
          />
          <Way
            ref={offline ? first : undefined}
            icon={<Banknote aria-hidden />}
            title={text.cash}
            detail={text.cashText}
            onClick={() => setStep({ name: 'cash' })}
          />
        </div>
      )}
      {step.name === 'card' && (
        <>
          <p role="status">{fill(text.waiting, fa, { total: formatMoney(total, fa) })}</p>
          <p className="text-sm text-secondary">{text.waitingNote}</p>
          <div className="flex flex-wrap gap-3">
            <Button autoFocus variant="primary" onClick={() => done()}>
              {text.paid}
            </Button>
            <Button onClick={() => setStep({ name: 'choose' })}>{text.back}</Button>
          </div>
        </>
      )}
      {step.name === 'cash' && (
        <Cash total={total} onPaid={done} onBack={() => setStep({ name: 'choose' })} />
      )}
      {step.name === 'done' && (
        <>
          {step.change && step.change.amount > 0n && (
            <p className="text-xl font-bold">
              {fill(text.change, fa, { change: formatMoney(step.change, fa) })}
            </p>
          )}
          <p>
            <Rich
              t={fa}
              text={text.doneText}
              values={{ code: <Ltr>{RECEIPT + localDigits(receipt, 'fa')}</Ltr> }}
            />
          </p>
          {offline && <p className="text-sm text-secondary">{text.doneOffline}</p>}
          <Button autoFocus variant="primary" large onClick={onClose} className="w-full">
            {text.next}
          </Button>
        </>
      )}
    </Dialog>
  );
}

type WayProps = {
  ref?: Ref<HTMLButtonElement>;
  icon: ReactNode;
  title: string;
  detail: string;
  disabled?: boolean;
  onClick: () => void;
};
const Way = ({ ref, icon, title, detail, disabled, onClick }: WayProps) => (
  <Button
    ref={ref}
    large
    disabled={disabled}
    onClick={onClick}
    className="w-full justify-start gap-4 text-start"
  >
    {icon}
    <span>
      <span className="block">{title}</span>
      <span className="block text-sm font-normal">{detail}</span>
    </span>
  </Button>
);

function Cash(props: { total: Money; onPaid: (change: Money) => void; onBack: () => void }) {
  const { total, onPaid, onBack } = props;
  const [given, setGiven] = useState<Money | null>(null);
  const enough = given && compare(given, total) >= 0;
  return (
    <Form
      action={async (data) => {
        const result = parseMoney(String(data.get('given') ?? ''), 'IRR');
        // An empty field means that the customer gave the exact amount.
        const money = result.ok ? result.money : total;
        if (!result.ok && result.reason !== 'empty') {
          return { errors: { given: fa(`ui.amount.problems.${result.reason}`) } };
        }
        if (compare(money, total) < 0) {
          const missing = formatMoney(subtract(total, money), fa);
          return { errors: { given: fill(text.short, fa, { missing }) } };
        }
        onPaid(subtract(money, total));
      }}
    >
      <MoneyField
        name="given"
        label={text.received}
        hint={text.exact}
        autoFocus
        onChange={setGiven}
      />
      <p role="status" className="min-h-8 text-lg font-bold">
        {enough && fill(text.change, fa, { change: formatMoney(subtract(given, total), fa) })}
      </p>
      <div className="flex flex-wrap gap-3">
        <Button type="submit" variant="primary">
          {text.save}
        </Button>
        <Button onClick={onBack}>{text.back}</Button>
      </div>
    </Form>
  );
}
