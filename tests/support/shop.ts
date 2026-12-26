import type { Client } from 'pg';
import type { Database, TenantScope } from '@/lib/db';
import { createContact } from '@/lib/crm/contacts';
import { createProduct, productById, type NewProduct } from '@/lib/shop/catalog';
import { countStock } from '@/lib/shop/stock';
import { newBusinesses } from './database';
import { inBusiness, newBranch, newMember, type NewMember } from './members';

/** A business in Iran with one branch and an owner, and short ways to work in it. */
export async function newShop(db: Database, owner: Client) {
  const [businessId] = (await newBusinesses(owner, 1, 'iran')) as [string];
  // The shop belongs to the third plan.
  await inBusiness(owner, businessId, () =>
    owner.query(
      `insert into "Subscription" ("businessId", "planId", "status")
       select $1, "id", 'active' from "Plan" where "code" = 'professional'`,
      [businessId],
    ),
  );
  const branchId = await newBranch(owner, businessId);
  const boss = await newMember(owner, businessId, { role: 'owner' });
  const as = <T>(id: string, fn: (s: TenantScope) => Promise<T>) =>
    db.withTenant({ businessId, actor: { type: 'user', id } }, fn);
  const system = <T>(fn: (s: TenantScope) => Promise<T>, id = 'test') =>
    db.withTenant({ businessId, actor: { type: 'system', id } }, fn);
  const member = (one: NewMember) => newMember(owner, businessId, one);
  /** Goods with this much in the stock. Prices are in rials. */
  async function goods(stock: number, more: Partial<NewProduct> = {}) {
    const { id } = await as(boss, (s) =>
      createProduct(s, { name: 'مانتو آوا', price: 10_000_000n, ...more }),
    );
    const { variants } = await as(boss, (s) => productById(s, id));
    if (stock > 0)
      await as(boss, (s) =>
        countStock(s, {
          nonce: crypto.randomUUID(),
          items: variants.map((one) => ({ variantId: one.id, seen: 0, stock })),
        }),
      );
    return { id, variants, variantId: variants[0]!.id };
  }
  const customer = (by = boss, phones: string[] = []) =>
    as(by, (s) => createContact(s, { name: 'مشتری نمونه', branchId, phones }));
  /** A chat of this customer on the website, where we may write. Returns its id. */
  const chat = (contactId: string, ownerId = boss) =>
    inBusiness(owner, businessId, async () => {
      const connection = await owner.query(
        `insert into "ChannelConnection" ("businessId", "branchId", "ownerId", medium, label, "secretHash",
           enabled) values ($1, $2, $3, 'web', 'Web', gen_random_uuid(), true) returning id`,
        [businessId, branchId, boss],
      );
      const { rows } = await owner.query(
        `insert into "Conversation" ("businessId", "branchId", "ownerId", "connectionId", sender, name,
           "contactId", "lastInbound") values ($1, $2, $3, $4, gen_random_uuid(), 'Test', $5, now())
         returning id::text`,
        [businessId, branchId, ownerId, connection.rows[0].id, contactId],
      );
      return rows[0].id as string;
    });
  /** What the shelf says, and what the ledger adds up to. They must always be the same. */
  const shelf = (variantId: string) =>
    system(async ({ tx }) => {
      const item = await tx.stockItem.findFirst({ where: { variantId } });
      const { _sum } = await tx.stockMovement.aggregate({
        where: { variantId },
        _sum: { quantity: true },
      });
      const open = await tx.stockHold.aggregate({
        where: { variantId, state: 'held' },
        _sum: { quantity: true },
      });
      return {
        onHand: item?.onHand ?? 0,
        held: item?.held ?? 0,
        ledger: _sum.quantity ?? 0,
        promised: open._sum.quantity ?? 0,
      };
    });
  /** The kinds of the alerts of one person. */
  const alerts = async (userId = boss): Promise<string[]> => {
    await owner.query('begin');
    await owner.query("select set_config('app.user_id', $1, true)", [userId]);
    const { rows } = await owner.query('select "kind" from "Alert" order by "id"');
    await owner.query('commit');
    return rows.map((row: { kind: string }) => row.kind);
  };
  return { alerts, chat, businessId, branchId, boss, as, system, member, goods, customer, shelf };
}
export type Shop = Awaited<ReturnType<typeof newShop>>;
/** For an expected shelf, where the ledger and the promises agree with it. */
export const holding = (onHand: number, held = 0) => ({
  onHand,
  held,
  ledger: onHand,
  promised: held,
});
