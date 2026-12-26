import { z } from 'zod';
import { newToken, hashToken, isToken } from '@/lib/accounts/token';
import { accessOf } from '@/lib/access';
import { startWork } from '@/lib/staff/work';
import { lockBusiness } from '@/lib/business/lock';
import { databaseNow, type TenantScope } from '@/lib/db';
import { writeAudit } from '@/lib/audit';
import { AppError } from '@/lib/errors';
import { command, decide, execute, requests, type Command } from './actions';
import { orderPreview } from './shop-tools';

async function owner(s: TenantScope) {
  const { access } = await startWork(s, 'agent.edit');
  if (access.role !== 'owner') throw new AppError('access.denied');
}
export async function startLink(s: TenantScope, connectionId: string) {
  await owner(s);
  const { tx, businessId } = s,
    userId = s.actor.id;
  if (
    !(await tx.channelConnection.count({
      where: {
        id: z.uuid().parse(connectionId),
        medium: 'telegram',
        enabled: true,
        deletedAt: null,
      },
    }))
  )
    throw new AppError('not_found');
  const code = newToken();
  const data = {
    expiresAt: new Date((await databaseNow(tx)).getTime() + 300000),
    tokenHash: hashToken(connectionId + ':' + code),
    chatId: null,
  };
  const row = await tx.staffBotLink.upsert({
    where: { businessId_userId: { businessId, userId } },
    create: { businessId, userId, ...data },
    update: { ...data, version: { increment: 1 } },
  });
  await writeAudit(s, {
    action: 'agent.link',
    targetType: 'StaffBotLink',
    targetId: row.id,
    after: { connected: false },
  });
  return code;
}
export async function buttons(s: TenantScope, id: string) {
  await owner(s);
  const link = await s.tx.staffBotLink.findFirst({
    where: { userId: s.actor.id, deletedAt: null },
  });
  const row = (await requests(s)).find((r) => r.id === id);
  if (
    !link?.chatId ||
    !row ||
    row.state !== 'pending' ||
    row.expiresAt <= (await databaseNow(s.tx))
  )
    throw new AppError('not_found');
  const accept = newToken(),
    reject = newToken();
  const key = link.chatId + ':' + link.version + ':';
  await s.tx.agentRequest.update({
    where: { id },
    data: { buttonHash: hashToken(key + accept) + '.' + hashToken(key + reject) },
  });
  await writeAudit(s, {
    action: 'agent.buttons',
    targetType: 'AgentRequest',
    targetId: id,
    after: { version: row.version },
  });
  return { accept, reject };
}
export async function botCommand(
  s: TenantScope,
  connectionId: string,
  sender: string,
  body: string,
  callback: boolean,
) {
  if (s.actor.type !== 'system' || s.actor.id !== connectionId || !/^\d+$/.test(sender))
    throw new AppError('access.denied');
  await lockBusiness(s);
  const { tx } = s;
  const chatId = connectionId + ':' + sender;
  if (!callback && body.startsWith('/start ')) {
    const code = body.slice(7);
    if (!isToken(code)) return false;
    const link = await tx.staffBotLink.findFirst({
      where: {
        tokenHash: hashToken(connectionId + ':' + code),
        chatId: null,
        deletedAt: null,
        expiresAt: { gt: await databaseNow(tx) },
      },
    });
    if (!link || (await tx.staffBotLink.count({ where: { chatId } }))) return false;
    const actor = { type: 'user' as const, id: link.userId };
    if ((await accessOf({ ...s, actor }))?.role !== 'owner') return false;
    await tx.staffBotLink.update({
      where: { id: link.id },
      data: { chatId, tokenHash: hashToken(newToken()), version: { increment: 1 } },
    });
    await writeAudit(s, {
      action: 'agent.link',
      targetType: 'StaffBotLink',
      targetId: link.id,
      after: { connected: true },
    });
    return true;
  }
  if (!callback || !isToken(body)) return false;
  const link = await tx.staffBotLink.findFirst({ where: { chatId, deletedAt: null } });
  if (!link) return false;
  const key = hashToken(chatId + ':' + link.version + ':' + body);
  const row = await tx.agentRequest.findFirst({
    where: {
      state: 'pending',
      deletedAt: null,
      OR: [{ buttonHash: { startsWith: key + '.' } }, { buttonHash: { endsWith: '.' + key } }],
    },
  });
  if (!row?.buttonHash) return false;
  const [approve, reject] = row.buttonHash.split('.');
  if (key !== approve && key !== reject) return false;
  const scope = { ...s, actor: { type: 'user' as const, id: link.userId } };
  await owner(scope);
  const changed = await decide(scope, row.id, row.digest, key === approve);
  if (changed.state === 'approved') await execute(scope, row.id, row.digest);
  return true;
}

import type { Database } from '@/lib/db';
import { decrypt } from '@/lib/crypto';
import { telegramTransport, type TelegramCall } from '@/lib/channels/telegram';
import { agents as labels } from '@/messages/fa/agents';

async function orderText(s: TenantScope, payload: Extract<Command, { tool: 'order' }>) {
  const { lines, total } = await orderPreview(s, payload);
  return [payload.title, ...lines, total];
}
// Commit the challenge before exposing it. Retrying replaces both buttons.
export async function sendDecision(
  db: Pick<Database, 'withTenant'>,
  businessId: string,
  userId: string,
  id: string,
  call: TelegramCall,
) {
  const next = await db.withTenant(
    { businessId, actor: { type: 'user', id: userId } },
    async (s) => {
      const { accept, reject } = await buttons(s, id);
      const link = await s.tx.staffBotLink.findFirstOrThrow({ where: { userId, deletedAt: null } });
      const [bot, recipient] = link.chatId!.split(':');
      if (!bot || !recipient) throw new AppError('not_found');
      const channel = await s.tx.channelConnection.findFirst({
        where: { id: bot, enabled: true, deletedAt: null, medium: 'telegram' },
      });
      if (!channel?.tokenBox) throw new AppError('not_found');
      const row = await s.tx.agentRequest.findFirstOrThrow({ where: { id } });
      const payload = command.parse(row.payload);
      const body = [
        labels[payload.tool],
        ...(payload.tool === 'order' ? await orderText(s, payload) : [JSON.stringify(payload)]),
        labels.expires + ' ' + row.expiresAt.toISOString(),
      ].join('\n');
      if (body.length > 4096) throw new AppError('crm.conflict');
      return {
        send: telegramTransport(await decrypt(s, 'channel:' + bot, channel.tokenBox), call),
        recipient,
        body,
        accept,
        reject,
      };
    },
  );
  return next.send({
    id,
    recipient: next.recipient,
    content: {
      type: 'buttons',
      body: next.body,
      buttons: [
        { text: labels.accept, value: next.accept },
        { text: labels.reject, value: next.reject },
      ],
    },
  });
}
