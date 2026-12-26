'use client';

import { useState, type ReactNode } from 'react';
import { FileDrop } from '@/components/ui/file-drop';
import { Form, SubmitButton, type FormResult } from '@/components/ui/form';
import { TextArea } from '@/components/ui/text-field';
import { useToast } from '@/components/ui/toast';
import { FILE_LIMITS, MAX_TEXT } from '@/lib/talk/limits';

type TalkFormProps = {
  action: (data: FormData) => Promise<FormResult>;
  texts: { text: string; file: string; fileHint: string; send: string; sent: string };
  /** Fields before the message, such as the subject. */
  children?: ReactNode;
};

/** A message with perhaps one file. After it is sent the fields are empty again. */
export function TalkForm({ action, texts, children }: TalkFormProps) {
  const toast = useToast();
  const [files, setFiles] = useState<File[]>([]);
  const [round, setRound] = useState(0);
  return (
    <Form
      key={round}
      action={(data) => {
        data.delete('file');
        if (files[0]) data.set('file', files[0]);
        return action(data);
      }}
      onDone={() => {
        setFiles([]);
        setRound(round + 1);
        toast({ text: texts.sent });
      }}
    >
      {children}
      <TextArea name="text" label={texts.text} rows={5} maxLength={MAX_TEXT} required />
      <FileDrop
        name="file"
        label={texts.file}
        hint={texts.fileHint}
        kinds={FILE_LIMITS.kinds}
        maxBytes={FILE_LIMITS.maxBytes}
        files={files}
        onChange={setFiles}
      />
      <div>
        <SubmitButton>{texts.send}</SubmitButton>
      </div>
    </Form>
  );
}
