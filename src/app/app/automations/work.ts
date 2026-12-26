import { allows } from '@/lib/access';
import type { Member } from '@/lib/accounts/server';
import { ACTION_NAMES, FIELDS, fits, type Step } from '@/lib/automation/schema';
import { placeOfBusiness } from '@/lib/billing/rules';
import { pipelines } from '@/lib/crm/sales';
import type { TenantScope } from '@/lib/db';
import { EVENT_NAMES, EVENT_TYPES } from '@/lib/events';
import type { Translate } from '@/lib/i18n/translate';
import type { EventChoice } from './builder';
import { eventText, type Around } from './words';

export const LIST = '/app/automations';

/** The stages that a step can name, and the place of the business. */
export async function aroundOf(s: TenantScope, { access }: Member) {
  const flows = allows(access, 'deal.view') ? await pipelines(s) : [];
  const place = await placeOfBusiness(s);
  return {
    place,
    stages: flows.flatMap(({ name, stages }) =>
      stages.map((one) => ({
        id: one.id,
        name: flows.length > 1 ? `${name} › ${one.name}` : one.name,
      })),
    ),
    currency: place.region === 'iran' ? 'IRR' : 'USD',
  } satisfies Around & { place: unknown };
}

/** The starts of the modules that are on. */
export const eventsFor = (t: Translate, { modules }: Pick<Member, 'modules'>): EventChoice[] =>
  EVENT_NAMES.filter((name) => {
    const { module: needs } = EVENT_TYPES[name];
    return needs === null || modules.has(needs);
  }).map((value) => {
    const { subject } = EVENT_TYPES[value];
    const id = '00000000-0000-7000-8000-000000000000';
    return {
      value,
      label: eventText(t, value),
      fields: FIELDS.filter((field) => fits({ do: 'if', field, value: 'yes' } as Step, subject)),
      actions: ACTION_NAMES.filter(
        (name) => name !== 'move' || fits({ do: name, stageId: id }, subject),
      ),
    };
  });
