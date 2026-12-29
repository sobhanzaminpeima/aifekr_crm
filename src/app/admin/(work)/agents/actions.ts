'use server';

import { z } from 'zod';
import { change, type Problems } from '@/app/admin/run';
import type { FormResult } from '@/components/ui/form';
import { LEVELS } from '@/lib/agents/rules';
import { readForm } from '@/lib/http/read-form';
import { saveCeiling, stopAgents } from '@/lib/platform/agents';

const HERE = '/admin/agents';
const PROBLEMS: Problems = {
  'agent.already': { text: (t) => t('platformAgents.already') },
};

export async function setStopped(
  kind: 'agent' | 'provider' | 'business',
  name: string,
  isStopped: boolean,
): Promise<FormResult> {
  const target = {
    kind: z.enum(['agent', 'provider', 'business']).parse(kind),
    name: String(name),
  };
  return change(
    HERE,
    (scope, proof) => stopAgents(scope, target, isStopped === true, proof),
    PROBLEMS,
  );
}

const form = z.strictObject({ level: z.enum(LEVELS) });
export async function setCeiling(
  kind: 'plans' | 'industries',
  id: string,
  data: FormData,
): Promise<FormResult> {
  const { level } = readForm(form, data);
  return change(
    HERE,
    (scope, proof) => saveCeiling(scope, { kind, id: String(id), level }, proof),
    PROBLEMS,
  );
}
