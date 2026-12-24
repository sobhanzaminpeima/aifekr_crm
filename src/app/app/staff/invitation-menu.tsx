'use client';

import { EllipsisVertical, RotateCw, X } from 'lucide-react';
import { useState } from 'react';
import { IconButton } from '@/components/ui/icon-button';
import { Menu } from '@/components/ui/menu';
import { useToast } from '@/components/ui/toast';
import { useAct } from '@/components/ui/use-act';
import { sendAgain, takeBack } from './actions';
import { Ask } from './ask';

type InvitationMenuProps = {
  id: string;
  again: string;
  cancel: string;
  texts: {
    more: string;
    againDone: string;
    cancelTitle: string;
    cancelText: string;
    cancelDone: string;
  };
};

export function InvitationMenu({ id, again, cancel, texts }: InvitationMenuProps) {
  const { act, busy } = useAct();
  const toast = useToast();
  const [asks, setAsks] = useState(false);
  const repeat = () =>
    act(async () => {
      const problem = await sendAgain(id);
      toast(problem ? { text: problem, tone: 'problem' } : { text: texts.againDone });
    });
  return (
    <>
      <Menu
        trigger={
          <IconButton label={texts.more} icon={<EllipsisVertical aria-hidden />} busy={busy} />
        }
        items={[
          { label: again, icon: <RotateCw aria-hidden />, onSelect: repeat },
          {
            label: cancel,
            icon: <X aria-hidden />,
            danger: true,
            onSelect: () => setAsks(true),
          },
        ]}
      />
      <Ask
        open={asks}
        onOpenChange={setAsks}
        title={texts.cancelTitle}
        text={texts.cancelText}
        confirmLabel={cancel}
        done={texts.cancelDone}
        work={() => takeBack(id)}
      />
    </>
  );
}
