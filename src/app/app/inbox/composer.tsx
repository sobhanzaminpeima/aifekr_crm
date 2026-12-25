'use client';
import { useState } from 'react';
import { SelectField, TextField } from '@/components/ui/text-field';
export function Composer({
  replies,
  pick,
  label,
}: {
  replies: string[];
  pick: string;
  label: string;
}) {
  const [value, setValue] = useState('');
  return (
    <>
      {!!replies.length && (
        <SelectField
          name="saved"
          label={pick}
          value=""
          onChange={(e) => {
            if (e.target.value) setValue(e.target.value);
          }}
          options={[
            { value: '', label: pick },
            ...Array.from(new Set(replies)).map((text) => ({ value: text, label: text })),
          ]}
        />
      )}
      <TextField
        label={label}
        name="body"
        required
        maxLength={4096}
        value={value}
        onChange={(e) => setValue(e.target.value)}
      />
    </>
  );
}
