'use client';

import { useRouter } from 'next/navigation';
import { useState, type ReactElement } from 'react';
import { ComboboxField } from '@/components/ui/combobox-field';
import { DateField } from '@/components/ui/date/date-field';
import { Form, SubmitButton } from '@/components/ui/form';
import { Dialog, Drawer } from '@/components/ui/overlay';
import { TextArea, TextField } from '@/components/ui/text-field';
import { useToast } from '@/components/ui/toast';
import { parsePhone } from '@/lib/phone';
import { formatDay, parseDay } from '@/lib/time';
import { cleanLine } from '@/lib/text/normalize';
import { localDigits, toLatinDigits } from '@/lib/text/digits';
import { business } from '@/messages/preview';
import { ZONE } from '../data';
import { fill } from '../parts/text';
import { fa, TODAY, type Person } from './data';
import { useBusiness } from './store';

const { people, meeting, person: personText } = business;
const lineOf = (data: FormData, name: string) => cleanLine(String(data.get(name) ?? ''));

/** A new customer with the least that is needed: a name. Then their page opens. */
export function AddPerson({ trigger }: { trigger: ReactElement }) {
  const router = useRouter();
  const toast = useToast();
  const { words, addPerson, to } = useBusiness();
  const [open, setOpen] = useState(false);
  return (
    <Drawer title={words.add} trigger={trigger} open={open} onOpenChange={setOpen}>
      <Form
        action={async (data) => {
          const name = lineOf(data, 'name');
          const typed = lineOf(data, 'phone');
          const phone = parsePhone(typed);
          const wrongPhone = typed !== '' && !phone.ok;
          if (!name || wrongPhone) {
            return {
              errors: {
                ...(name ? {} : { name: people.nameProblem }),
                ...(wrongPhone ? { phone: people.phoneProblem } : {}),
              },
            };
          }
          const id = addPerson(name, phone.ok ? phone.e164 : undefined);
          setOpen(false);
          toast({ text: fill(people.saved, fa, { name, many: words.many }) });
          router.push(to('customers', id));
        }}
      >
        <TextField name="name" label={people.fullName} required autoFocus autoComplete="off" />
        <TextField name="phone" kind="phone" label={people.phone} hint={people.phoneHint} />
        <div>
          <SubmitButton>{fill(people.save, fa, { one: words.one })}</SubmitButton>
        </div>
      </Form>
    </Drawer>
  );
}

const TIME = /^([01]?\d|2[0-3])(?::([0-5]\d))?$/;

/** An appointment of the clinic or a meeting of the lawyer. It becomes the next step of the person. */
export function AddMeeting({ trigger, person }: { trigger: ReactElement; person?: Person }) {
  const toast = useToast();
  const { words, persons, nameOf, meet } = useBusiness();
  const [open, setOpen] = useState(false);
  return (
    <Drawer title={words.make} trigger={trigger} open={open} onOpenChange={setOpen}>
      <Form
        action={async (data) => {
          const who = person?.id ?? lineOf(data, 'who');
          const what = lineOf(data, 'what');
          const day = parseDay(lineOf(data, 'day'), 'jalali');
          const time = TIME.exec(toLatinDigits(lineOf(data, 'time')));
          const errors = {
            ...(who ? {} : { who: meeting.whoProblem }),
            ...(what ? {} : { what: meeting.whatProblem }),
            ...(day.ok ? {} : { day: meeting.dayProblem }),
            ...(time ? {} : { time: meeting.timeProblem }),
          };
          if (!day.ok || !time || Object.keys(errors).length > 0) return { errors };
          const when = fill(meeting.at, fa, {
            day: formatDay(day.day, 'fa', 'long'),
            time: localDigits(`${time[1]}:${time[2] ?? '00'}`, 'fa'),
          });
          meet(who, fill(meeting.text, fa, { what, when }));
          setOpen(false);
          toast({ text: fill(words.made, fa, { name: nameOf(who), when }) });
        }}
      >
        {!person && (
          <ComboboxField
            name="who"
            label={meeting.who}
            required
            options={persons.map(({ id, name }) => ({ value: id, label: name }))}
          />
        )}
        <TextField name="what" label={words.what} placeholder={words.whatHint} required />
        <DateField
          name="day"
          label={meeting.day}
          required
          calendar="jalali"
          zone={ZONE}
          min={TODAY}
        />
        <TextField
          name="time"
          kind="number"
          label={meeting.time}
          placeholder={meeting.timeHint}
          required
        />
        <div>
          <SubmitButton>{fill(meeting.save, fa, { what: words.make })}</SubmitButton>
        </div>
      </Form>
    </Drawer>
  );
}

type AddNoteProps = { person: Person; open: boolean; onOpenChange: (open: boolean) => void };

export function AddNote({ person, open, onOpenChange }: AddNoteProps) {
  const { addNote } = useBusiness();
  return (
    <Dialog
      title={personText.note}
      description={personText.noteHint}
      open={open}
      onOpenChange={onOpenChange}
    >
      <Form
        action={async (data) => {
          const text = lineOf(data, 'note');
          if (!text) return { errors: { note: personText.noteProblem } };
          addNote(person.id, { kind: 'note', title: personText.noteTitle, text });
          onOpenChange(false);
        }}
      >
        <TextArea name="note" label={personText.noteField} required rows={3} />
        <div>
          <SubmitButton>{personText.noteSave}</SubmitButton>
        </div>
      </Form>
    </Dialog>
  );
}
