import type { Action } from '@/lib/access';
import type { ModuleName } from '@/lib/business/modules';

/** What a key can be allowed. Each one also needs the right of the person whose key it is. */
export const SCOPES = {
  'customers.read': 'customer.view',
  'customers.write': 'customer.edit',
  'deals.read': 'deal.view',
  'deals.write': 'deal.edit',
  'tasks.read': 'task.view',
  'tasks.write': 'task.edit',
  'products.read': 'product.view',
  'orders.read': 'order.view',
  'orders.write': 'order.edit',
  'invoices.read': 'invoice.view',
} as const satisfies Record<string, Action>;
export type Scope = keyof typeof SCOPES;
export const SCOPE_NAMES = Object.keys(SCOPES) as [Scope, ...Scope[]];
export const MODULE_OF: Partial<Record<string, ModuleName>> = {
  products: 'shop',
  orders: 'shop',
  invoices: 'invoices',
};
/** Requests in one minute, for each key. */
export const PER_MINUTE = 120;
