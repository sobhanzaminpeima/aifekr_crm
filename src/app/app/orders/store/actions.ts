'use server';
import { configure, savePage, verifyStore } from '@/lib/shop/store';
import { isForDevelopers } from '@/lib/developer';
import { reader, shopWork } from '../../products/work';
export async function updateStore(
  business: string,
  mode: 'save' | 'prove' | 'page',
  data: FormData,
) {
  const { text, count } = reader(data);
  return shopWork(business, async (s) => {
    if (mode === 'prove') {
      // Only the server operator supplies the simulated TXT record.
      await verifyStore(s, async (name) =>
        isForDevelopers() && process.env.CRM_STORE_TXT_NAME === name
          ? [process.env.CRM_STORE_TXT_VALUE ?? '']
          : [],
      );
    } else {
      const common = { version: count('version'), slug: text('slug') };
      if (mode === 'page')
        await savePage(s, {
          ...common,
          title: text('title'),
          body: text('body'),
          description: text('description'),
          published: text('published') === 'yes',
        });
      else
        await configure(s, {
          ...common,
          name: text('name'),
          intro: text('intro'),
          domain: text('domain'),
          keywords: text('keywords'),
          theme: text('theme') as 'simple' | 'ink' | 'garden',
          branchId: text('branchId'),
          enabled: text('enabled') === 'yes',
        });
    }
    return '/app/orders/store?done=saved';
  });
}
