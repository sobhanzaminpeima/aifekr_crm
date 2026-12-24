'use client';

import { Globe, MessageSquareText, Send, type LucideIcon } from 'lucide-react';
import { useState } from 'react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Drawer } from '@/components/ui/overlay';
import { useToast } from '@/components/ui/toast';
import { business } from '@/messages/preview';
import { fill } from '../parts/text';
import { fa } from './data';
import { Page } from './gate';
import { useBusiness, type ChannelId } from './store';

const text = business.channels;
const icons: Record<ChannelId, LucideIcon> = {
  telegram: Send,
  site: Globe,
  sms: MessageSquareText,
};
const CHANNELS = Object.keys(text.items) as ChannelId[];

/** Where messages come from: what is connected, and one button for what is not. */
export function Channels() {
  const { isConnected, connect } = useBusiness();
  const toast = useToast();
  return (
    <Page title={business.screens.channels} text={text.text}>
      <ul className="max-w-3xl divide-y divide-border border-y border-border">
        {CHANNELS.map((id) => {
          const { name, text: about } = text.items[id];
          const on = isConnected(id);
          const Icon = icons[id];
          return (
            <li key={id} className="flex flex-wrap items-center gap-x-4 gap-y-3 py-4">
              <span className="grid size-control shrink-0 place-items-center rounded-md bg-surface-2 text-secondary">
                <Icon aria-hidden className="size-5" />
              </span>
              <div className="min-w-0 flex-1 basis-52">
                <h2 className="flex flex-wrap items-center gap-x-3 text-md">
                  {name}
                  <Badge tone={on ? 'success' : 'neutral'}>{on ? text.on : text.off}</Badge>
                </h2>
                <p className="text-sm text-secondary">{about}</p>
              </div>
              {on ? (
                <Button
                  variant="quiet"
                  onClick={() => {
                    connect(id, false);
                    toast({
                      text: fill(text.disconnected, fa, { name }),
                      action: { label: fa('ui.undo'), onSelect: () => connect(id, true) },
                    });
                  }}
                >
                  {fill(text.disconnect, fa, { name })}
                </Button>
              ) : (
                <Connect id={id} />
              )}
            </li>
          );
        })}
      </ul>
    </Page>
  );
}

/** Says what will happen before anything opens, and never asks for a password. */
function Connect({ id }: { id: ChannelId }) {
  const { connect } = useBusiness();
  const toast = useToast();
  const [open, setOpen] = useState(false);
  const { name } = text.items[id];
  const title = fill(text.connect, fa, { name });
  return (
    <Drawer
      title={title}
      open={open}
      onOpenChange={setOpen}
      trigger={<Button variant={id === 'telegram' ? 'primary' : 'secondary'}>{title}</Button>}
    >
      <h3 className="text-md">{text.stepsLabel}</h3>
      <ol className="grid list-[persian] gap-3 ps-5">
        {text.steps[id].map((one) => (
          <li key={one}>{one}</li>
        ))}
      </ol>
      <p className="text-sm text-secondary">{text.sample}</p>
      <div>
        <Button
          variant="primary"
          onClick={() => {
            setOpen(false);
            connect(id, true);
            toast({ text: fill(text.connected, fa, { name }) });
          }}
        >
          {text.allow}
        </Button>
      </div>
    </Drawer>
  );
}
