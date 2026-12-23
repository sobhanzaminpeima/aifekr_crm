'use client';

import { Ellipsis, Pencil, Printer, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { ComboboxField } from '@/components/ui/combobox-field';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { IconButton } from '@/components/ui/icon-button';
import { Menu } from '@/components/ui/menu';
import { Dialog, Drawer } from '@/components/ui/overlay';
import { TextField } from '@/components/ui/text-field';
import { useToast } from '@/components/ui/toast';
import type { Texts } from './sample-form';

export function SampleOverlays({
  texts,
  fields,
}: {
  texts: Texts['overlays'];
  fields: Texts['fields'];
}) {
  const toast = useToast();
  const [open, setOpen] = useState(false);
  const undo = { label: texts.undo, onSelect: () => toast({ text: texts.restored }) };
  return (
    <div className="flex flex-wrap items-center gap-3">
      <Dialog
        open={open}
        onOpenChange={setOpen}
        trigger={<Button>{texts.dialog}</Button>}
        title={texts.dialogTitle}
        description={texts.dialogText}
        footer={
          <Button variant="primary" onClick={() => setOpen(false)}>
            {texts.save}
          </Button>
        }
      >
        <TextField
          name="title"
          label={texts.dialogField}
          defaultValue={texts.drawerTitle}
          required
        />
      </Dialog>
      <Drawer
        trigger={<Button>{texts.drawer}</Button>}
        title={texts.drawerTitle}
        description={texts.drawerText}
      >
        <ComboboxField
          name="drawer-city"
          label={fields.city}
          options={Object.entries(fields.cities).map(([value, label]) => ({ value, label }))}
        />
      </Drawer>
      <ConfirmDialog
        trigger={<Button variant="danger">{texts.confirm}</Button>}
        title={texts.confirmTitle}
        text={texts.confirmText}
        confirmLabel={texts.confirm}
        onConfirm={async () => toast({ text: texts.deleted, action: undo })}
      />
      <Menu
        trigger={<IconButton label={texts.menu} icon={<Ellipsis aria-hidden />} />}
        items={[
          {
            label: texts.menuEdit,
            icon: <Pencil aria-hidden />,
            onSelect: () => setOpen(true),
          },
          { label: texts.menuPrint, icon: <Printer aria-hidden />, onSelect: () => window.print() },
          {
            label: texts.menuDelete,
            icon: <Trash2 aria-hidden />,
            danger: true,
            onSelect: () => toast({ text: texts.deleted, action: undo }),
          },
        ]}
      />
      <Button variant="quiet" onClick={() => toast({ text: texts.problemText, tone: 'problem' })}>
        {texts.problem}
      </Button>
    </div>
  );
}
