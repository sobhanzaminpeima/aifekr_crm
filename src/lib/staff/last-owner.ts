import { AppError } from '@/lib/errors';

/**
 * The database keeps the last active owner of a business. Put every change of a role or a status of a
 * member in this: `await keepingOwner(tx.membership.update(...))`. When it would take the last owner,
 * it throws "staff.last_owner". The transaction is over then, so let the error end it.
 */
export async function keepingOwner<T>(change: PromiseLike<T>): Promise<T> {
  try {
    return await change;
  } catch (error) {
    if (error instanceof Error && error.message.includes('last_owner:')) {
      throw new AppError('staff.last_owner');
    }
    throw error;
  }
}
