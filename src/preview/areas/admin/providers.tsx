'use client';

import { KeyRound, Pause, Play, Plus } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useState, type ReactElement } from 'react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { RadioGroup } from '@/components/ui/choice';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { Form, SubmitButton } from '@/components/ui/form';
import { Dialog, Drawer } from '@/components/ui/overlay';
import { TextField } from '@/components/ui/text-field';
import { useToast } from '@/components/ui/toast';
import { cleanLine } from '@/lib/text/normalize';
import { admin } from '@/messages/preview';
import { fa } from '../../business/data';
import { fill } from '../../parts/text';
import { hrefOf } from '../names';
import { usePlace } from '../use-place';
import type { ProviderRow } from './data';
import { isAnthropic, permits, type Region } from './policy';
import { useAdmin } from './store';

const text = admin.models;
const { provider: words } = text;
const REGIONS = Object.keys(text.regions) as Region[];
const lineOf = (data: FormData, name: string) => cleanLine(String(data.get(name) ?? ''));

export function Providers() {
  const { providers } = useAdmin();
  return (
    <div className="grid gap-4">
      <ul className="divide-y divide-border">
        {providers.map((provider) => (
          <ProviderItem key={provider.id} provider={provider} />
        ))}
      </ul>
      <p>
        <AddProvider
          trigger={
            <Button>
              <Plus aria-hidden />
              {words.add}
            </Button>
          }
        />
      </p>
    </div>
  );
}

function regionLine(provider: ProviderRow, region: Region): string {
  if (region === 'iran' && isAnthropic(provider)) return words.closed;
  const values = { region: text.regions[region], source: provider.regions[region] ?? '' };
  return fill(permits(provider, region) ? words.source : words.noSource, fa, values);
}

/** The key is never shown, also not a part of it: only that there is one, and since when. */
function keyLine({ key }: ProviderRow): string {
  if (key === 'own') return words.keyOwn;
  if (key === 'none') return words.keyNone;
  return key === 'new' ? words.keyNew : fill(words.keySet, fa, { day: key });
}

function ProviderItem({ provider }: { provider: ProviderRow }) {
  const { changeProvider } = useAdmin();
  const toast = useToast();
  const { id, name, kind, condition } = provider;
  const open = REGIONS.filter((region) => permits(provider, region));
  const facts = [
    {
      label: words.permitted,
      value: (
        <ul>
          {REGIONS.map((region) => (
            <li key={region}>{regionLine(provider, region)}</li>
          ))}
        </ul>
      ),
    },
    { label: words.data, value: provider.data },
    { label: words.key, value: keyLine(provider) },
  ];
  return (
    <li className="grid gap-4 py-6 first:pt-2">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <h2 className="text-md">{name}</h2>
        <Badge
          tone={condition === 'on' ? 'success' : condition === 'stopped' ? 'neutral' : 'danger'}
        >
          {words.conditions[condition]}
        </Badge>
        {words.kinds[kind] !== name && (
          <span className="text-sm text-secondary">{words.kinds[kind]}</span>
        )}
        {open.length === 0 && <Badge tone="warning">{words.nowhere}</Badge>}
      </div>
      <dl className="grid gap-x-10 gap-y-3 text-sm lg:grid-cols-[2fr_1fr_1fr]">
        {facts.map(({ label, value }) => (
          <div key={label}>
            <dt className="text-secondary">{label}</dt>
            <dd>{value}</dd>
          </div>
        ))}
      </dl>
      <div className="flex flex-wrap gap-2">
        {condition === 'stopped' ? (
          <Button
            onClick={() => {
              changeProvider(id, { condition: 'on' });
              toast({ text: fill(words.started, fa, { name }) });
            }}
          >
            <Play aria-hidden />
            {words.start}
          </Button>
        ) : (
          <ConfirmDialog
            trigger={
              <Button aria-label={`${words.stop}: ${name}`}>
                <Pause aria-hidden />
                {words.stop}
              </Button>
            }
            title={fill(words.stopOf, fa, { name })}
            text={words.stopText}
            confirmLabel={words.stop}
            onConfirm={async () => {
              changeProvider(id, { condition: 'stopped' });
              toast({ text: fill(words.stopped, fa, { name }) });
            }}
          />
        )}
        {kind !== 'own' && <ReplaceKey provider={provider} />}
        {kind === 'compatible' && open.length < REGIONS.length && <Permit provider={provider} />}
      </div>
    </li>
  );
}

/** There is no field: nobody should be asked for a real key in a prototype. */
function ReplaceKey({ provider: { id, name } }: { provider: ProviderRow }) {
  const { changeProvider } = useAdmin();
  const toast = useToast();
  const [open, setOpen] = useState(false);
  return (
    <Dialog
      title={fill(words.replaceOf, fa, { name })}
      description={words.replaceText}
      open={open}
      onOpenChange={setOpen}
      trigger={
        <Button aria-label={`${words.replace}: ${name}`}>
          <KeyRound aria-hidden />
          {words.replace}
        </Button>
      }
      footer={
        <Button
          variant="primary"
          onClick={() => {
            changeProvider(id, { key: 'new' });
            setOpen(false);
            toast({ text: fill(words.replaced, fa, { name }) });
          }}
        >
          {words.replaceYes}
        </Button>
      }
    >
      <p className="text-sm">{admin.sensitive}</p>
    </Dialog>
  );
}

function Permit({ provider }: { provider: ProviderRow }) {
  const { permit } = useAdmin();
  const toast = useToast();
  const [open, setOpen] = useState(false);
  const { name } = provider;
  return (
    <Drawer
      title={fill(words.permitOf, fa, { name })}
      description={words.permitText}
      open={open}
      onOpenChange={setOpen}
      trigger={<Button aria-label={`${words.permit}: ${name}`}>{words.permit}</Button>}
    >
      <Form
        action={async (data) => {
          const region = lineOf(data, 'region') as Region | '';
          const source = lineOf(data, 'source');
          if (!region || !source) {
            return {
              errors: {
                ...(region ? {} : { region: words.permitWhich }),
                ...(source ? {} : { source: words.permitProblem }),
              },
            };
          }
          if (region === 'iran' && isAnthropic(provider)) {
            return { errors: { region: text.route.refusals.anthropic } };
          }
          permit(provider, region, source);
          setOpen(false);
          toast({ text: fill(words.permitDone, fa, { region: text.regions[region], name }) });
        }}
      >
        <RadioGroup
          name="region"
          label={text.region}
          required
          options={REGIONS.filter((region) => !provider.regions[region]).map((region) => {
            const closed = region === 'iran' && isAnthropic(provider);
            return {
              value: region,
              label: text.regions[region],
              detail: closed ? text.route.refusals.anthropic : undefined,
              disabled: closed,
            };
          })}
        />
        <TextField
          name="source"
          label={words.permitSource}
          hint={words.permitHint}
          required
          autoComplete="off"
        />
        <div>
          <SubmitButton>{words.permitSave}</SubmitButton>
        </div>
      </Form>
    </Drawer>
  );
}

/** Starts without a region and without a key, so nothing can reach it by mistake. */
export function AddProvider({ trigger }: { trigger: ReactElement }) {
  const router = useRouter();
  const { state } = usePlace();
  const { providers, addProvider } = useAdmin();
  const toast = useToast();
  const [open, setOpen] = useState(false);
  return (
    <Drawer
      title={words.add}
      description={words.addText}
      open={open}
      onOpenChange={setOpen}
      trigger={trigger}
    >
      <Form
        action={async (data) => {
          const name = lineOf(data, 'name');
          const address = lineOf(data, 'address');
          const isAddress = /^https:\/\/[^\s/]+\.[^\s]+$/i.test(address);
          if (!name || !isAddress) {
            return {
              errors: {
                ...(name ? {} : { name: words.nameProblem }),
                ...(isAddress ? {} : { address: words.addressProblem }),
              },
            };
          }
          addProvider({
            id: `new-${providers.length}`,
            name,
            address,
            kind: 'compatible',
            regions: {},
            condition: 'on',
            data: words.dataText.fresh,
            key: 'none',
          });
          setOpen(false);
          toast({ text: fill(words.added, fa, { name }) });
          // The first provider ends the empty state.
          if (state === 'empty') router.push(`${hrefOf('models')}?tab=providers`);
        }}
      >
        <TextField name="name" label={words.name} required autoComplete="off" />
        <TextField
          name="address"
          kind="code"
          label={words.address}
          hint={words.addressHint}
          required
          autoComplete="off"
        />
        <div>
          <SubmitButton>{words.save}</SubmitButton>
        </div>
      </Form>
    </Drawer>
  );
}
