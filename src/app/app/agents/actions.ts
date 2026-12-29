'use server';
import { spend } from '@/lib/accounts/heavy';
import { reportError } from '@/lib/report';
import { redirect, notFound } from 'next/navigation';
import { z } from 'zod';
import { requireMember } from '@/lib/accounts/server';
import { withTenant, databaseNow } from '@/lib/db';
import { isForPilot } from '@/lib/developer';
import { AppError } from '@/lib/errors';
import { getT } from '@/lib/i18n/server';
import { authorize } from '@/lib/access';
import { newToken } from '@/lib/accounts/token';
import { toLatinDigits } from '@/lib/text/digits';
import {
  decide,
  execute,
  propose,
  revise,
  undoTask,
  requests,
  tools,
  setPolicy,
  policyInput,
} from '@/lib/agents/actions';
import { addKnowledge, publishKnowledge, removeKnowledge } from '@/lib/agents/knowledge';
import { fetchPage, textUpload } from '@/lib/agents/sources';

import { install, clearSample } from '@/lib/team/setup';
import { INDUSTRIES } from '@/lib/business/industries';
import { classify } from '@/lib/team/lead';
type Mode =
  | 'ask'
  | 'install'
  | 'clearSample'
  | 'accept'
  | 'reject'
  | 'edit'
  | 'undo'
  | 'batch'
  | 'draft'
  | 'policy'
  | 'qa'
  | 'file'
  | 'url'
  | 'publish'
  | 'remove';
export async function submitAgent(businessId: string, mode: Mode, data: FormData) {
  if (!isForPilot()) notFound();
  const member = await requireMember(),
    t = await getT();
  if (member.businessId !== businessId) return { message: t('ui.noPermission.title') };
  const ctx = { businessId, actor: { type: 'user' as const, id: member.person.userId } };
  const get = (key: string) => z.string().parse(data.get(key));
  let tab = '';
  try {
    if (mode === 'file' || mode === 'url') {
      await withTenant(ctx, (s) => authorize(s, 'knowledge.edit'));
      await spend(member.person.userId, 'fetch');
      const file = data.get('file');
      const source = mode === 'file' && file instanceof File ? file.name : get('url');
      const body =
        mode === 'file' && file instanceof File ? await textUpload(file) : await fetchPage(source);
      await withTenant(ctx, (s) => addKnowledge(s, { title: get('title'), body, source }, true));
      tab = 'knowledge';
    } else
      await withTenant(ctx, async (s) => {
        if (mode === 'ask') {
          await authorize(s, 'agent.view');
          tab = 'lead&topic=' + classify(get('question'));
          return;
        }
        if (mode === 'install' || mode === 'clearSample') {
          tab = 'setup';
          if (mode === 'install')
            await install(s, {
              industry: z.enum(INDUSTRIES).parse(get('industry')),
              channel: get('channel'),
              product: get('product'),
              team: get('colleagues'),
              voice: get('voice'),
              hour: Number(toLatinDigits(get('hour'))),
              version: Number(get('version')),
            });
          else await clearSample(s);
          return;
        }
        if (mode === 'draft') {
          const dueAt = new Date((await databaseNow(s.tx)).getTime() + 86400000).toISOString();
          await propose(s, {
            agent: 'followup',
            eventKey: get('key'),
            payload: { tool: 'task', contactId: get('contact'), title: get('title'), dueAt },
            source: t('agents.input'),
            reason: get('reason'),
          });
          return;
        }
        if (mode === 'policy') {
          const value = policyInput.parse({
            name: get('agent'),
            level: get('level'),
            stopped: data.has('stop'),
            monthlyCap: Number(toLatinDigits(get('cap'))),
          });
          await setPolicy(s, value);
          tab = 'control';
          return;
        }
        if (mode === 'qa') {
          await addKnowledge(s, {
            title: get('title'),
            body: get('body'),
            source: t('agents.input'),
          });
          tab = 'knowledge';
          return;
        }
        if (mode === 'publish' || mode === 'remove') {
          const action = mode === 'publish' ? publishKnowledge : removeKnowledge;
          if (mode === 'remove' && !data.has('confirm')) throw new AppError('access.denied');
          await action(s, get('id'), Number(get('version')));
          tab = 'knowledge';
          return;
        }
        if (mode === 'batch') {
          const selected = z.array(z.string()).min(1).max(20).parse(data.getAll('item'));
          const rows = await requests(s);
          for (const key of new Set(selected)) {
            const row = rows.find((r) => r.id + ':' + r.digest === key);
            if (!row || row.state !== 'pending' || tools[row.payload.tool].risk !== 'low')
              throw new AppError('access.denied');
            const result = await decide(s, row.id, row.digest, true);
            if (result.state === 'approved') await execute(s, row.id, row.digest);
          }
          return;
        }
        const id = get('id'),
          digest = get('digest');
        if (mode === 'edit') await revise(s, id, digest, get('body'));
        else if (mode === 'undo') await undoTask(s, id, digest);
        else if (mode === 'reject' || mode === 'accept') {
          const row = await decide(s, id, digest, mode === 'accept');
          if (mode === 'accept' && row.state === 'approved') await execute(s, id, digest);
        } else throw new AppError('access.denied');
      });
  } catch (error) {
    if (!(error instanceof AppError || error instanceof z.ZodError))
      await reportError(error, 'agents.submit');
    return { message: t('agents.fail') };
  }
  redirect('/app/agents?tab=' + tab + '&saved=' + newToken().slice(0, 6));
}

import { startLink } from '@/lib/agents/bot';
export async function linkBot(businessId: string, id: string) {
  if (!isForPilot()) notFound();
  const member = await requireMember();
  if (member.businessId !== businessId) return null;
  return withTenant({ businessId, actor: { type: 'user', id: member.person.userId } }, (s) =>
    startLink(s, id),
  );
}
