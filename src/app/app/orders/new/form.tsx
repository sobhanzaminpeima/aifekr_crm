'use client';

import { useShopT } from '@/components/shell/shop-texts';
import { saveNewOrder } from '../actions';
import { OrderEditor, type OrderEditorProps } from '../editor';

export function NewOrderForm({
  contactId,
  ...props
}: Omit<OrderEditorProps, 'submits' | 'initial'> & { contactId: string }) {
  const t = useShopT();
  const save = (place: boolean): OrderEditorProps['submits'][number]['onSubmit'] => {
    return (input, total) => saveNewOrder(props.business, { ...input, contactId, place, total });
  };
  return (
    <OrderEditor
      {...props}
      submits={[
        { label: t('shop.orders.place'), onSubmit: save(true) },
        { label: t('shop.orders.save'), onSubmit: save(false) },
      ]}
    />
  );
}
