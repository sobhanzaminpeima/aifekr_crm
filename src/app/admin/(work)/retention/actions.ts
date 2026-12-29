'use server';

import { z } from 'zod';
import { change } from '@/app/admin/run';
import type { FormResult } from '@/components/ui/form';
import { readForm } from '@/lib/http/read-form';
import { decideTouch, markFixed, saveCareRules, saveJourney } from '@/lib/platform/care';
import { readCount } from '../businesses/parts/fields';
import { PROBLEMS } from './problems';

const HERE = '/admin/retention';
const JOURNEYS = '/admin/retention/journeys';
const text = z.string().max(5000);
const id = z.uuid();
const count = (typed: string) => readCount(typed) ?? NaN;

const sendForm = z.strictObject({ text, units: text.optional() });
export async function approve(touch: string, data: FormData): Promise<FormResult> {
  const input = readForm(sendForm, data);
  const units = readCount(input.units ?? '') ?? 0;
  return change(
    HERE,
    (scope, proof) =>
      decideTouch(scope, id.parse(touch), { kind: 'send', text: input.text, units }, proof),
    PROBLEMS,
  );
}
export async function put(touch: string, as: 'call' | 'dismiss'): Promise<FormResult> {
  const kind = z.enum(['call', 'dismiss']).parse(as);
  return change(HERE, (scope) => decideTouch(scope, id.parse(touch), { kind }), PROBLEMS);
}
export async function fixed(reason: string): Promise<FormResult> {
  return change(HERE, (scope) => markFixed(scope, String(reason)), PROBLEMS);
}

const on = z.literal('on').optional();
const journeyForm = z.strictObject({
  isOn: on,
  needsYes: on,
  holdout: text,
  textFa: text,
  textEn: text,
});
export async function edit(code: string, data: FormData): Promise<FormResult> {
  const { isOn, needsYes, holdout, ...texts } = readForm(journeyForm, data);
  return change(
    JOURNEYS,
    (scope, proof) =>
      saveJourney(
        scope,
        String(code),
        { ...texts, isOn: !!isOn, needsYes: !!needsYes, holdout: count(holdout) },
        proof,
      ),
    PROBLEMS,
  );
}

const rulesForm = z.strictObject({
  referralUnits: text,
  referralMonth: text,
  giftUnits: text,
  bigFrom: text,
});
export async function editRules(data: FormData): Promise<FormResult> {
  const input = readForm(rulesForm, data);
  return change(
    JOURNEYS,
    (scope, proof) =>
      saveCareRules(
        scope,
        {
          referralUnits: count(input.referralUnits),
          referralMonth: count(input.referralMonth),
          giftUnits: count(input.giftUnits),
          bigFrom: count(input.bigFrom),
        },
        proof,
      ),
    PROBLEMS,
  );
}
