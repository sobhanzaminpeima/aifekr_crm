'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { useShopT } from '@/components/shell/shop-texts';
import { FileDrop } from '@/components/ui/file-drop';
import { Form, SubmitButton } from '@/components/ui/form';
import { findOwners, finishImage, sendImage, startImage } from './actions';

const MAX_BYTES = 8 * 1024 * 1024;
const digestOf = async (file: File) =>
  Array.from(
    new Uint8Array(await crypto.subtle.digest('SHA-256', await file.arrayBuffer())),
    (byte) => byte.toString(16).padStart(2, '0'),
  ).join('');

async function send(business: string, productId: string, file: File) {
  const { id, received, chunk } = await startImage(business, {
    productId,
    name: file.name,
    size: file.size,
    digest: await digestOf(file),
  });
  let at = received;
  while (at < file.size) {
    const data = new FormData();
    data.set('part', file.slice(at, at + chunk));
    at = await sendImage(business, id, at, data);
  }
  await finishImage(business, id);
}

type PicturesProps = {
  business: string;
  /** Without it, the name of each file says to which product it belongs. */
  productId?: string;
  importId?: string;
  max: number;
};

/** Sends pictures one after the other. What has arrived before a problem stays. */
export function Pictures({ business, productId, importId, max }: PicturesProps) {
  const t = useShopT();
  const router = useRouter();
  const [files, setFiles] = useState<File[]>([]);
  const [now, setNow] = useState<string>();
  const [result, setResult] = useState<string[]>([]);
  return (
    <Form
      action={async () => {
        if (files.length === 0) return {};
        const owners = productId
          ? null
          : new Map(
              (
                await findOwners(
                  business,
                  files.map(({ name }) => name),
                  importId,
                )
              ).map((one) => [one.file, one.productId]),
            );
        const lost: string[] = [];
        const failed: File[] = [];
        let done = 0;
        for (const file of files) {
          const owner = productId ?? owners?.get(file.name);
          if (!owner) {
            lost.push(file.name);
            continue;
          }
          setNow(file.name);
          try {
            await send(business, owner, file);
            done++;
          } catch {
            failed.push(file);
          }
        }
        setNow(undefined);
        setFiles(failed);
        setResult([
          ...(done ? [t('shop.imageDone', { count: done })] : []),
          ...(lost.length ? [t('shop.imageUnmatched', { names: lost.join('، ') })] : []),
        ]);
        router.refresh();
        return failed.length ? { message: t('shop.imageFailed', { count: failed.length }) } : {};
      }}
    >
      <FileDrop
        name="pictures"
        label={t('shop.imageFiles')}
        hint={t('shop.imagesText')}
        kinds={['image']}
        maxBytes={MAX_BYTES}
        max={max}
        files={files}
        onChange={setFiles}
      />
      <div role="status" className="grid gap-1 text-sm wrap-anywhere empty:hidden">
        {now && <p>{t('shop.imageSending', { name: now })}</p>}
        {!now && result.map((line) => <p key={line}>{line}</p>)}
      </div>
      <div>
        <SubmitButton variant="secondary">{t('shop.imageAdd')}</SubmitButton>
      </div>
    </Form>
  );
}
