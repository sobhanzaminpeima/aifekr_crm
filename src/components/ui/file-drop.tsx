'use client';

import { FileText, Upload, X } from 'lucide-react';
import { useRef, useState } from 'react';
import { useT } from '@/lib/i18n/client';
import type { UiTranslate } from '@/lib/i18n/translate';
import { acceptOf, chooseFiles, type FileKind, type FileProblem } from '@/lib/files/check';
import { formatNumber } from '@/lib/text/digits';
import { cx } from './cx';
import { LabelText, useField, type FieldInfo } from './field';
import { IconButton } from './icon-button';

const KB = 1024;
const MB = KB * KB;

/** One digit after the point only for small files: ۲٫۴ مگابایت. */
export function sizeText(bytes: number, t: UiTranslate): string {
  const large = bytes >= MB;
  const size = bytes / (large ? MB : KB);
  const rounded = size < 10 ? Math.ceil(size * 10) / 10 : Math.ceil(size);
  return t(large ? 'ui.files.sizes.mb' : 'ui.files.sizes.kb', {
    count: formatNumber(rounded, t.locale),
  });
}

type FileDropProps = FieldInfo & {
  kinds: readonly FileKind[];
  maxBytes: number;
  /** One file, if it is not given. */
  max?: number;
  files: readonly File[];
  onChange: (files: File[]) => void;
  required?: boolean;
  disabled?: boolean;
};

/**
 * Chooses files, by the window of the device or by dropping them, and checks type, size and first
 * bytes. It sends nothing; the page gets the files.
 */
export function FileDrop(props: FileDropProps) {
  const { name, label, hint, error, kinds, maxBytes, max = 1, files, onChange } = props;
  const { required, disabled } = props;
  const t = useT();
  const { control, notes } = useField({ name, hint, error }, required);
  const input = useRef<HTMLInputElement>(null);
  const [over, setOver] = useState(false);
  const [checking, setChecking] = useState(false);
  const [refused, setRefused] = useState<{ name: string; problem: FileProblem }[]>([]);

  const names = kinds
    .map((kind) => t(`ui.files.kinds.${kind}`))
    .reduceRight((rest, first) => t('ui.files.or', { first, rest }));
  const size = sizeText(maxBytes, t);

  async function take(list: FileList | null) {
    // Copied at once, because the browser empties the list after the event.
    const added = [...(list ?? [])];
    if (input.current) input.current.value = '';
    if (added.length === 0 || checking || disabled) return;
    setChecking(true);
    try {
      const result = await chooseFiles(files, added, { kinds, maxBytes, max });
      setRefused(result.refused);
      onChange(result.files);
    } finally {
      setChecking(false);
    }
  }
  const problemText = (problem: FileProblem) => {
    if (problem === 'type') return t('ui.files.problems.type', { kinds: names });
    if (problem === 'large') return t('ui.files.problems.large', { size });
    if (problem === 'many') return t('ui.files.problems.many', { count: max });
    return t(`ui.files.problems.${problem}`);
  };
  return (
    <div className="grid min-w-0 gap-1.5">
      <span className="text-sm font-medium">
        <LabelText label={label} required={required} />
      </span>
      <label
        onDragOver={(event) => {
          event.preventDefault();
          event.dataTransfer.dropEffect = disabled ? 'none' : 'copy';
          setOver(true);
        }}
        onDragLeave={() => setOver(false)}
        onDrop={(event) => {
          event.preventDefault();
          setOver(false);
          void take(event.dataTransfer.files);
        }}
        className={cx(
          'relative grid justify-items-center gap-1 rounded-md border border-dashed px-4 py-6 text-center text-sm',
          'has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-accent',
          'has-disabled:bg-surface-2 has-disabled:text-muted',
          over ? 'border-accent bg-accent-soft' : 'border-field-border hover:bg-surface-2',
        )}
      >
        <Upload aria-hidden className="size-6 text-secondary" />
        <input
          {...control}
          ref={input}
          type="file"
          accept={acceptOf(kinds)}
          multiple={max > 1}
          // The files are kept here, so the browser cannot know that one is chosen.
          required={false}
          aria-required={required}
          disabled={disabled}
          aria-label={`${label}: ${t('ui.files.choose', { count: max })}`}
          onChange={(event) => void take(event.target.files)}
          className="sr-only"
        />
        <span>
          <span className="font-medium text-accent underline underline-offset-4">
            {t('ui.files.choose', { count: max })}
          </span>
          {/* There is nothing to drop on a phone. */}
          <span className="hidden text-secondary pointer-fine:inline"> {t('ui.files.drop')}</span>
        </span>
        <span className="text-secondary">{t('ui.files.limit', { kinds: names, size })}</span>
      </label>
      {notes}
      <p role="status" className="text-sm text-secondary empty:hidden">
        {checking && t('ui.files.checking')}
      </p>
      <ul role="alert" className="grid gap-1 text-sm text-danger empty:hidden">
        {refused.map((one, index) => (
          <li key={index}>
            <bdi className="font-medium">{one.name}</bdi>: {problemText(one.problem)}
          </li>
        ))}
      </ul>
      {files.length > 0 && (
        <ul aria-label={t('ui.files.chosen')} className="divide-y divide-border">
          {files.map((file, index) => (
            <li key={index} className="flex items-center gap-3 py-1">
              <FileText aria-hidden className="size-5 shrink-0 text-secondary" />
              <span className="min-w-0 grow text-sm">
                <bdi className="block font-medium">{file.name}</bdi>
                <span className="text-secondary">{sizeText(file.size, t)}</span>
              </span>
              <IconButton
                label={t('ui.files.remove', { name: file.name })}
                icon={<X aria-hidden />}
                onClick={() => {
                  setRefused([]);
                  onChange(files.filter((one) => one !== file));
                  input.current?.focus();
                }}
              />
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
