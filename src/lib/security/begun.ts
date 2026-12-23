import type { AccountsScope } from '@/lib/db';

/**
 * Ends what a person has begun somewhere and not finished: the second step of a sign-in, a recovery,
 * a new passkey, and codes by SMS for a new proof. Whatever began with an older way to sign in stops
 * when that way changes. Call it after lockPerson() and before the change itself: a sign-in locks
 * its step first and then the code or the app, so two requests never wait for each other.
 */
export async function endBegun(tx: AccountsScope['tx'], userId: string): Promise<void> {
  await tx.$queryRaw`
    update "SecurityStep" set "endedAt" = clock_timestamp()
    where "userId" = ${userId}::uuid and "endedAt" is null`;
  await tx.$queryRaw`
    update "SignInCode" set "endedAt" = clock_timestamp()
    where "userId" = ${userId}::uuid and "purpose" = 'prove_again' and "endedAt" is null`;
}
