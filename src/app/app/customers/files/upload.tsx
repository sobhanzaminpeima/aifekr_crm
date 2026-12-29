'use client';
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { Form, SubmitButton } from '@/components/ui/form';
import { checkFile } from '@/lib/files/check';
import { startUpload, uploadPart, finishUpload } from './actions';
export function Attachment({
  business,
  contactId,
  labels,
}: {
  business: string;
  contactId: string;
  labels: { select: string; submit: string; failed: string; invalid: string; progress: string };
}) {
  const router = useRouter();
  const [percent, set] = useState<number | null>(null);
  return (
    <Form
      action={async (form) => {
        const file = form.get('file');
        if (
          !(file instanceof File) ||
          (await checkFile(file, { kinds: ['image', 'pdf'], maxBytes: 20 * 1024 * 1024 }))
        )
          return { message: labels.invalid };
        try {
          set(0);
          const hash = await crypto.subtle.digest('SHA-256', await file.arrayBuffer());
          const digest = Array.from(new Uint8Array(hash), (n) =>
            n.toString(16).padStart(2, '0'),
          ).join('');
          const { id, received, chunk } = await startUpload(business, {
            contactId,
            name: file.name,
            size: file.size,
            digest,
          });
          let at = received;
          while (at < file.size) {
            const data = new FormData();
            data.set('part', file.slice(at, at + chunk));
            at = await uploadPart(business, id, at, data);
            set(Math.round((100 * at) / file.size));
          }
          await finishUpload(business, id);
          router.refresh();
        } catch {
          return { message: labels.failed };
        } finally {
          set(null);
        }
      }}
    >
      <label className="grid gap-2">
        {labels.select}
        <input
          name="file"
          type="file"
          className="min-w-0 max-w-full text-sm"
          accept=".jpg,.jpeg,.png,.webp,.pdf"
          required
        />
      </label>
      {percent !== null && <progress value={percent} max={100} aria-label={labels.progress} />}
      <SubmitButton>{labels.submit}</SubmitButton>
    </Form>
  );
}
