'use client';

import { useShopT } from '@/components/shell/shop-texts';
import { saveDraft } from '../../actions';
import { OrderEditor, type OrderEditorProps } from '../../editor';

export function DraftForm({
  id,
  version,
  ...props
}: Omit<OrderEditorProps, 'submits'> & { id: string; version: number }) {
  const t = useShopT();
  return (
    <OrderEditor
      {...props}
      submits={[
        {
          label: t('shop.orders.saveChange'),
          onSubmit: (input) => saveDraft(props.business, { ...input, id, version }),
        },
      ]}
    />
  );
}
