'use client';

import { startTransition, useState, type ReactElement } from 'react';
import { ChoiceChips } from '@/components/ui/choice';
import { Form, SubmitButton } from '@/components/ui/form';
import { MoneyField } from '@/components/ui/money-field';
import { Drawer } from '@/components/ui/overlay';
import { TextField } from '@/components/ui/text-field';
import { useToast } from '@/components/ui/toast';
import { parseMoney } from '@/lib/money';
import { localDigits } from '@/lib/text/digits';
import { cleanLine } from '@/lib/text/normalize';
import { business } from '@/messages/preview';
import { fill } from '../parts/text';
import { swatches } from '../samples';
import { fa, type ColourId, type ProductId } from './data';
import { useBusiness } from './store';

const { form, ...text } = business.products;
const COLOURS = Object.keys(text.colours) as ColourId[];
const SIZES = ['36', '38', '40', '42', '44', 'S', 'M', 'L', 'XL'] as const;

type AddProductProps = { trigger: ReactElement; onAdded: (id: ProductId) => void };

/** A new product with its colours and sizes. The stock comes next, in the grid that opens. */
export function AddProduct({ trigger, onAdded }: AddProductProps) {
  const toast = useToast();
  const { products, addProduct } = useBusiness();
  const [open, setOpen] = useState(false);
  return (
    <Drawer
      title={text.add}
      description={text.addText}
      trigger={trigger}
      open={open}
      // The button answers at once; the drawer is drawn after that, which takes a slow phone longer.
      onOpenChange={(now) => (now ? startTransition(() => setOpen(true)) : setOpen(false))}
    >
      <Form
        action={async (data) => {
          const name = cleanLine(String(data.get('name') ?? ''));
          const price = parseMoney(String(data.get('price') ?? ''), 'IRR');
          const rows = COLOURS.filter((one) => data.getAll('colours').includes(one));
          const columns = SIZES.filter((one) => data.getAll('sizes').includes(one));
          const known = products.some((one) => one.name === name);
          if (!name || known || !price.ok || !rows.length || !columns.length) {
            return {
              errors: {
                ...(name && !known ? {} : { name: known ? form.sameName : form.nameProblem }),
                ...(price.ok ? {} : { price: form.priceProblem }),
                ...(rows.length ? {} : { colours: form.coloursProblem }),
                ...(columns.length ? {} : { sizes: form.sizesProblem }),
              },
            };
          }
          onAdded(addProduct({ name, price: price.money, rows, columns }));
          setOpen(false);
          toast({ text: fill(text.added, fa, { name }) });
        }}
      >
        <TextField
          name="name"
          label={form.name}
          hint={form.nameHint}
          required
          autoFocus
          autoComplete="off"
        />
        <MoneyField name="price" label={form.price} hint={form.priceHint} required />
        <ChoiceChips
          name="colours"
          label={form.colours}
          options={COLOURS.map((value) => ({
            value,
            label: text.colours[value],
            colour: swatches[value],
          }))}
        />
        <ChoiceChips
          name="sizes"
          label={form.sizes}
          options={SIZES.map((value) => ({ value, label: localDigits(value, 'fa') }))}
        />
        <div>
          <SubmitButton>{form.save}</SubmitButton>
        </div>
      </Form>
    </Drawer>
  );
}
