'use server';

import { requireMember } from '@/lib/accounts/server';
import { privateStore } from '@/lib/files/storage';
import { answerProvider, closeMyTalk, writeToProvider } from '@/lib/resellers/inbox';
import { messageOf } from '@/lib/talk';
import { memberWork, reader } from '../../products/work';
import { MESSAGES } from '../provider/work';

/** The file goes to the storage before the message, and only for somebody who is signed in. */
const messageFrom = async (data: FormData) => {
  await requireMember();
  return messageOf(data, privateStore);
};
export async function write(business: string, data: FormData) {
  const read = reader(data);
  return memberWork(business, async (s) => {
    const id = await writeToProvider(s, {
      id: read.text('id'),
      subject: read.text('subject'),
      ...(await messageFrom(data)),
    });
    return `${MESSAGES}/${id}`;
  });
}
export async function answer(business: string, id: string, data: FormData) {
  return memberWork(business, async (s) => answerProvider(s, id, await messageFrom(data)));
}
export async function close(business: string, id: string) {
  return memberWork(business, (s) => closeMyTalk(s, id));
}
