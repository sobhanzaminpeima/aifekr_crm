'use server';

import type { FormResult } from '@/components/ui/form';
import { requireProof } from '@/lib/accounts/proof';
import { requireMember } from '@/lib/accounts/server';
import { createKey, revokeKey } from '@/lib/api/keys';
import type { Scope } from '@/lib/api/scopes';
import { addEndpoint, changeEndpoint, resendAll, resendDelivery } from '@/lib/api/webhooks';
import type { TenantScope } from '@/lib/db';
import type { EventType } from '@/lib/events';
import { notFound } from 'next/navigation';
import { isForPilot } from '@/lib/developer';
import { memberWork, reader, shopWork } from '../../products/work';

const PAGE = '/app/settings/api';
/** `secret` is in this one answer and nowhere else. */
export type SecretResult = FormResult & { secret?: string };

/** For what is shown once: the person proves who it is right before. */
async function makeSecret(
  business: string,
  make: (s: TenantScope, proof: ReturnType<typeof requireProof>) => Promise<string>,
): Promise<SecretResult> {
  if (!isForPilot()) notFound();
  const { person } = await requireMember();
  const work = async (s: TenantScope): Promise<SecretResult> => ({
    secret: await make(s, requireProof(person)),
  });
  return memberWork(business, work, PAGE);
}

export async function addKey(business: string, data: FormData): Promise<SecretResult> {
  const { text, has, many } = reader(data);
  const days = Number(text('days'));
  return makeSecret(business, async (s, proof) => {
    const made = await createKey(
      s,
      {
        name: text('name'),
        // The service checks each of them.
        scopes: many('scopes') as Scope[],
        isTest: has('isTest'),
        days: days > 0 ? days : null,
      },
      proof,
    );
    return made.key;
  });
}
export async function dropKey(business: string, id: string) {
  return shopWork(business, (s) => revokeKey(s, id));
}

export async function addHook(business: string, data: FormData): Promise<SecretResult> {
  const { text, many } = reader(data);
  return makeSecret(business, async (s, proof) => {
    const made = await addEndpoint(
      s,
      { url: text('url'), events: many('events') as EventType[] },
      proof,
    );
    return made.secret;
  });
}
export async function changeHook(
  business: string,
  change: { id: string; version: number; to: 'on' | 'off' | 'delete' },
) {
  return shopWork(business, (s) => changeEndpoint(s, change));
}
export async function sendAllAgain(business: string, id: string) {
  return shopWork(business, async (s) => void (await resendAll(s, id)));
}
export async function sendAgain(business: string, id: string) {
  return shopWork(business, async (s) => void (await resendDelivery(s, id)));
}
