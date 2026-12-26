import { refresh } from 'next/cache';
import { redirect } from 'next/navigation';
import type { FormResult } from '@/components/ui/form';
import { withNext } from '@/lib/accounts/redirect';
import type { PartnerScope } from '@/lib/db';
import { AppError } from '@/lib/errors';
import { getT } from '@/lib/i18n/server';
import type { MessageKey } from '@/lib/i18n/translate';
import type { PartnerProof } from '@/lib/resellers/roles';
import { asPartner } from '@/lib/resellers/server';

// For the pages and server actions of /partner. The services decide; this turns a refusal into words.

type Problem = { key: MessageKey; field?: string };
const PROBLEMS: Record<string, Problem> = {
  'access.denied': { key: 'partner.problems.denied' },
  not_found: { key: 'partner.problems.not_found' },
  'partner.input': { key: 'partner.problems.input' },
  'partner.phone': { key: 'partner.problems.phone', field: 'phone' },
  'partner.name': { key: 'partner.problems.name', field: 'name' },
  'partner.person': { key: 'partner.problems.name', field: 'person' },
  'partner.no_apply': { key: 'partner.problems.no_apply' },
  'partner.sold.terms': { key: 'partner.problems.terms' },
  'partner.sold.status': { key: 'partner.problems.status' },
  'partner.sold.blocked': { key: 'partner.problems.blocked' },
  'partner.sold.price': { key: 'partner.problems.price' },
  'partner.sold.period': { key: 'partner.problems.period' },
  'partner.sold.limit': { key: 'partner.problems.limit' },
  'partner.nothing': { key: 'partner.problems.nothing' },
  'partner.no_trial': { key: 'partner.problems.no_trial' },
  'partner.no_refund': { key: 'partner.problems.no_refund' },
  'partner.terms_over': { key: 'partner.problems.terms_over' },
  'partner.elsewhere': { key: 'partner.problems.elsewhere', field: 'phone' },
  'partner.last_owner': { key: 'partner.problems.last_owner' },
  'partner.reference': { key: 'partner.problems.reference', field: 'reference' },
  'partner.reference_used': { key: 'partner.problems.reference_used', field: 'reference' },
  'partner.amount': { key: 'partner.problems.amount', field: 'amount' },
  'brand.name': { key: 'partner.problems.name', field: 'name' },
  'brand.ours': { key: 'partner.problems.ours', field: 'name' },
  'brand.colour': { key: 'partner.problems.colour', field: 'colour' },
  'brand.colour_format': { key: 'partner.problems.colour', field: 'colour' },
  'brand.colour_grey': { key: 'partner.problems.colour_grey', field: 'colour' },
  'brand.colour_too_light': { key: 'partner.problems.colour_light', field: 'colour' },
  'brand.colour_like_waiting': { key: 'partner.problems.colour_waiting', field: 'colour' },
  'brand.colour_like_danger': { key: 'partner.problems.colour_danger', field: 'colour' },
  'brand.senderLine': { key: 'partner.problems.phone', field: 'senderLine' },
  'brand.supportPhone': { key: 'partner.problems.phone', field: 'supportPhone' },
  'brand.supportEmail': { key: 'partner.problems.email', field: 'supportEmail' },
  'brand.chatLine': { key: 'partner.problems.link', field: 'chatLine' },
  'brand.changed': { key: 'partner.problems.changed' },
  'brand.domain': { key: 'partner.problems.domain', field: 'domain' },
  'brand.domain_taken': { key: 'partner.problems.domain_taken' },
  'brand.first': { key: 'partner.brand.first' },
  'brand.line': { key: 'partner.problems.line' },
  'talk.text': { key: 'talk.problems.text', field: 'text' },
  'talk.subject': { key: 'talk.problems.subject', field: 'subject' },
  'talk.file': { key: 'talk.problems.file', field: 'file' },
  'talk.over': { key: 'talk.problems.over' },
  'mass.nobody': { key: 'partner.home.noneFound' },
  'mass.typed': { key: 'partner.messages.typed', field: 'typed' },
  'mass.over': { key: 'partner.problems.changed' },
};

export const provePage = (here: string) => withNext('/app/account/prove', here);

/** The words for an expected problem; anything else goes on. */
export async function refused(error: unknown, here: string): Promise<FormResult> {
  if (!(error instanceof AppError)) throw error;
  if (error.code === 'proof.needed') redirect(provePage(here));
  const problem = Object.hasOwn(PROBLEMS, error.code) ? PROBLEMS[error.code] : undefined;
  if (!problem) throw error;
  const text = (await getT())(problem.key as 'partner.problems.input');
  return problem.field ? { errors: { [problem.field]: text } } : { message: text };
}

/** Runs one change in one transaction for a server action. */
export async function change(
  here: `/partner${string}`,
  work: (scope: PartnerScope, proof: PartnerProof | undefined) => Promise<unknown>,
): Promise<FormResult> {
  try {
    await asPartner(work);
  } catch (error) {
    return refused(error, here);
  }
  refresh();
  return {};
}

/** What a page shows. null: it is not there, or not for this person; the answer is the same. */
export async function read<Found>(
  work: (scope: PartnerScope) => Promise<Found>,
): Promise<Found | null> {
  try {
    return await asPartner(work);
  } catch (error) {
    if (error instanceof AppError && ['access.denied', 'not_found'].includes(error.code))
      return null;
    throw error;
  }
}
