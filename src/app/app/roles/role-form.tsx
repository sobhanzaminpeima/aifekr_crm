'use client';

import { useRouter } from 'next/navigation';
import { Button } from '@/components/ui/button';
import { useField } from '@/components/ui/field';
import { Form, SubmitButton } from '@/components/ui/form';
import { TextField } from '@/components/ui/text-field';
import { useToast } from '@/components/ui/toast';
import type { Messages } from '@/messages';
import type { Shape } from '@/messages/shape';
import { Ask } from '../staff/ask';
import { Boxes, withLists } from '../staff/place-fields';
import { removeRole, saveRole } from './actions';

type RoleFormProps = {
  roleId: string | null;
  draft?: string;
  name?: string;
  chosen: readonly string[];
  groups: { label: string; options: { value: string; label: string }[] }[];
  texts: Shape<Messages['staff']>['roles'];
};

export function RoleForm({ roleId, draft, name, chosen, groups, texts }: RoleFormProps) {
  const router = useRouter();
  const toast = useToast();
  return (
    <Form
      className="max-w-4xl"
      draft={draft}
      action={(data) => saveRole(roleId, withLists(data, 'actions'))}
      onDone={() => {
        toast({ text: roleId ? texts.changed : texts.made });
        if (!roleId) router.push('/app/roles');
      }}
    >
      <div className="max-w-lg">
        <TextField
          name="name"
          label={texts.name}
          hint={texts.nameHint}
          defaultValue={name}
          autoComplete="off"
          maxLength={60}
          required
        />
      </div>
      <Permissions label={texts.may} hint={texts.limitNote} groups={groups} chosen={chosen} />
      <div>
        <SubmitButton>{texts.save}</SubmitButton>
      </div>
    </Form>
  );
}

type PermissionsProps = Pick<RoleFormProps, 'groups' | 'chosen'> & { label: string; hint: string };

function Permissions({ label, hint, groups, chosen }: PermissionsProps) {
  // The problem belongs to all groups together, so it stands once above them.
  const { notes } = useField({ name: 'actions', hint });
  return (
    <div className="grid gap-4">
      <h2 className="text-lg">{label}</h2>
      {notes}
      <div className="grid items-start gap-x-10 gap-y-6 sm:grid-cols-2">
        {groups.map((group) => (
          <Boxes
            key={group.label}
            name="actions"
            label={group.label}
            options={group.options}
            chosen={chosen}
            quiet
          />
        ))}
      </div>
    </div>
  );
}

type DeleteRoleProps = { roleId: string; label: string; title: string; text: string; done: string };

export function DeleteRole({ roleId, label, title, text, done }: DeleteRoleProps) {
  const router = useRouter();
  return (
    <div>
      <Ask
        trigger={<Button variant="danger">{label}</Button>}
        title={title}
        text={text}
        confirmLabel={label}
        done={done}
        work={() => removeRole(roleId)}
        onDone={() => router.replace('/app/roles')}
      />
    </div>
  );
}
