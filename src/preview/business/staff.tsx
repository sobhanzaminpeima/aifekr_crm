'use client';

import { EllipsisVertical, UserRoundPlus } from 'lucide-react';
import { useState } from 'react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { RadioGroup } from '@/components/ui/choice';
import { Form, SubmitButton } from '@/components/ui/form';
import { IconButton } from '@/components/ui/icon-button';
import { Menu } from '@/components/ui/menu';
import { Drawer } from '@/components/ui/overlay';
import { Table } from '@/components/ui/table';
import { SelectField, TextField } from '@/components/ui/text-field';
import { useToast } from '@/components/ui/toast';
import { parsePhone } from '@/lib/phone';
import { cleanLine } from '@/lib/text/normalize';
import { business } from '@/messages/preview';
import { fill } from '../parts/text';
import { fa } from './data';
import { Page } from './gate';
import { useBusiness, type Colleague, type RoleId } from './store';

const text = business.staff;
const { roles, columns } = text;
/** There is one owner, so nobody else can get this role here. */
const OTHERS = (Object.keys(roles) as RoleId[]).filter((role) => role !== 'owner');
const roleOptions = OTHERS.map((role) => ({
  value: role,
  label: `${roles[role].name}: ${roles[role].sees}`,
}));

/** Who works here, what everybody sees, and who may come in. */
export function Staff() {
  const { staff, state } = useBusiness();
  const [open, setOpen] = useState<{ what: 'role' | 'remove'; id: string }>();
  const close = () => setOpen(undefined);
  const rows = state === 'empty' ? staff.filter(({ role }) => role === 'owner') : staff;
  const chosen = staff.find(({ id }) => id === open?.id);
  return (
    <Page title={business.screens.staff} text={text.text} actions={<Invite />}>
      <Table
        caption={text.caption}
        rows={rows}
        rowKey={({ id }) => id}
        columns={[
          {
            key: 'name',
            header: columns.name,
            cell: ({ name, closed }) => (
              <span className="flex flex-wrap items-center gap-x-2">
                <strong className="font-medium">{name}</strong>
                {closed && <Badge>{text.closed}</Badge>}
              </span>
            ),
          },
          { key: 'role', header: columns.role, cell: ({ role }) => roles[role].name },
          {
            key: 'sees',
            header: columns.sees,
            cell: ({ role, closed }) => (closed ? text.nothing : roles[role].sees),
          },
          { key: 'seen', header: columns.seen, cell: ({ seen }) => seen },
          {
            key: 'more',
            header: text.actions,
            corner: true,
            cell: ({ id, name, role, closed }) =>
              role === 'owner' || closed ? (
                <span className="text-secondary max-sm:sr-only">{text.fixed}</span>
              ) : (
                <Menu
                  trigger={
                    <IconButton
                      label={fill(text.more, fa, { name })}
                      icon={<EllipsisVertical aria-hidden />}
                    />
                  }
                  items={[
                    { label: text.change, onSelect: () => setOpen({ what: 'role', id }) },
                    {
                      label: text.remove,
                      danger: true,
                      onSelect: () => setOpen({ what: 'remove', id }),
                    },
                  ]}
                />
              ),
          },
        ]}
      />
      <p className="text-sm text-secondary">{text.ownerNote}</p>
      {chosen && open?.what === 'role' && <ChangeRole person={chosen} onClose={close} />}
      {chosen && open?.what === 'remove' && <Remove person={chosen} onClose={close} />}
      <section className="grid gap-3">
        <h2 className="text-lg">{text.rolesTitle}</h2>
        <dl className="grid gap-x-10 gap-y-4 sm:grid-cols-2 lg:grid-cols-3">
          {OTHERS.map((role) => (
            <div key={role} className="text-sm">
              <dt className="font-medium">{roles[role].name}</dt>
              <dd>{roles[role].sees}</dd>
              <dd className="text-secondary">{fill(text.not, fa, { what: roles[role].not })}</dd>
            </div>
          ))}
        </dl>
      </section>
    </Page>
  );
}

function Invite() {
  const { invite } = useBusiness();
  const toast = useToast();
  const [open, setOpen] = useState(false);
  return (
    <Drawer
      title={text.invite}
      open={open}
      onOpenChange={setOpen}
      trigger={
        <Button variant="primary">
          <UserRoundPlus aria-hidden />
          {text.invite}
        </Button>
      }
    >
      <Form
        action={async (data) => {
          const name = cleanLine(String(data.get('name') ?? ''));
          const role = data.get('role') as RoleId | null;
          const phone = parsePhone(String(data.get('phone') ?? ''));
          if (!name || !phone.ok || !role) {
            return {
              errors: {
                ...(name ? {} : { name: business.people.nameProblem }),
                ...(phone.ok ? {} : { phone: business.people.phoneProblem }),
                ...(role ? {} : { role: text.roleProblem }),
              },
            };
          }
          invite(name, role);
          setOpen(false);
          toast({ text: fill(text.sent, fa, { name }) });
        }}
      >
        <TextField name="name" label={business.people.fullName} required autoComplete="off" />
        <TextField name="phone" kind="phone" label={text.phone} hint={text.phoneHint} required />
        <RadioGroup name="role" label={text.role} options={roleOptions} required />
        <div>
          <SubmitButton>{text.send}</SubmitButton>
        </div>
      </Form>
    </Drawer>
  );
}

type OneProps = { person: Colleague; onClose: () => void };

function ChangeRole({ person: { id, name, role }, onClose }: OneProps) {
  const { changeColleague } = useBusiness();
  const toast = useToast();
  return (
    <Drawer title={fill(text.changeOf, fa, { name })} open onOpenChange={onClose}>
      <Form
        action={async (data) => {
          const next = data.get('role') as RoleId;
          changeColleague(id, { role: next });
          toast({
            text: fill(text.changed, fa, { name, role: roles[next].name }),
            action: { label: fa('ui.undo'), onSelect: () => changeColleague(id, { role }) },
          });
          onClose();
        }}
      >
        <RadioGroup
          name="role"
          label={text.role}
          options={roleOptions}
          defaultValue={role}
          required
        />
        <div>
          <SubmitButton>{text.save}</SubmitButton>
        </div>
      </Form>
    </Drawer>
  );
}

function Remove({ person: { id, name }, onClose }: OneProps) {
  const { staff, changeColleague } = useBusiness();
  const toast = useToast();
  const others = staff.filter((one) => one.id !== id && !one.closed);
  return (
    <Drawer
      title={fill(text.removeOf, fa, { name })}
      description={fill(text.removeText, fa, { name })}
      open
      onOpenChange={onClose}
    >
      <Form
        action={async (data) => {
          const to = others.find((one) => one.id === data.get('to'))!.name;
          changeColleague(id, { closed: true });
          toast({
            text: fill(text.removed, fa, { name, to }),
            action: {
              label: fa('ui.undo'),
              onSelect: () => changeColleague(id, { closed: false }),
            },
          });
          onClose();
        }}
      >
        <SelectField
          name="to"
          label={text.giveTo}
          required
          options={others.map((one) => ({ value: one.id, label: one.name }))}
        />
        <div>
          <SubmitButton variant="danger">{text.remove}</SubmitButton>
        </div>
      </Form>
    </Drawer>
  );
}
