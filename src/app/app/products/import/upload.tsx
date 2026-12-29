'use client';

import { useState } from 'react';
import { useShopT } from '@/components/shell/shop-texts';
import { RadioGroup } from '@/components/ui/choice';
import { FileDrop } from '@/components/ui/file-drop';
import { Form, SubmitButton } from '@/components/ui/form';
import { SelectField } from '@/components/ui/text-field';
import { localDigits } from '@/lib/text/digits';
import { readGoods, type ProductInspection } from './actions';

const FIELDS = [
  'name',
  'sku',
  'barcode',
  'price',
  'compareAt',
  'cost',
  'stock',
  'category',
  'option',
  'description',
  'image',
] as const;
const ENCODINGS = ['utf-8', 'utf-16le', 'utf-16be', 'windows-1256'];

export function GoodsUpload({ business }: { business: string }) {
  const t = useShopT();
  const [files, setFiles] = useState<File[]>([]);
  const [step, setStep] = useState<ProductInspection>();
  const isText = files[0]?.name.toLowerCase().endsWith('.csv');
  return (
    <Form
      action={async (data) => {
        const file = files[0];
        if (!file) return { errors: { file: t('shop.problems.file') } };
        data.set('file', file);
        const result = await readGoods(business, step ? 'preview' : 'inspect', data);
        if (result.inspection) setStep(result.inspection);
        return { message: result.message };
      }}
    >
      <FileDrop
        name="file"
        label={t('shop.import.file')}
        kinds={['sheet']}
        maxBytes={900_000}
        files={files}
        onChange={(chosen) => {
          setFiles(chosen);
          setStep(undefined);
        }}
        required
      />
      <RadioGroup
        name="stock"
        required
        label={t('shop.import.stock')}
        defaultValue="set"
        options={[
          { value: 'set', label: t('shop.import.stockSet') },
          { value: 'keep', label: t('shop.import.stockKeep') },
        ]}
      />
      <SelectField
        name="status"
        required
        label={t('shop.import.newState')}
        options={[
          { value: 'active', label: t('shop.status.active') },
          { value: 'draft', label: t('shop.status.draft') },
        ]}
      />
      {isText && (
        <SelectField
          name="encoding"
          label={t('shop.import.encoding')}
          onChange={() => setStep(undefined)}
          options={[
            { value: '', label: t('shop.import.detect') },
            ...ENCODINGS.map((value) => ({ value, label: value })),
          ]}
        />
      )}
      {step && (
        <fieldset key={files[0]?.name} className="grid min-w-0 gap-4">
          <legend className="mb-3 text-lg">{t('shop.import.columnsTitle')}</legend>
          {step.remembered && (
            <p className="text-sm text-secondary">{t('shop.import.remembered')}</p>
          )}
          <div className="grid gap-4 sm:grid-cols-2">
            {step.headers.map((header, index) => (
              <SelectField
                key={index}
                name={`field-${index}`}
                label={header || localDigits(index + 1, t.locale)}
                defaultValue={new Map(step.fields).get(index) ?? ''}
                options={[
                  { value: '', label: t('shop.import.ignore') },
                  ...FIELDS.map((value) => ({ value, label: t(`shop.import.fields.${value}`) })),
                ]}
              />
            ))}
          </div>
          {step.asksUnit && (
            <RadioGroup
              name="unit"
              label={t('shop.import.askUnit')}
              required
              options={[
                { value: 'toman', label: t('shop.import.toman') },
                { value: 'rial', label: t('shop.import.rial') },
              ]}
            />
          )}
        </fieldset>
      )}
      <div>
        <SubmitButton>{t(step ? 'shop.import.preview' : 'shop.import.read')}</SubmitButton>
      </div>
    </Form>
  );
}
