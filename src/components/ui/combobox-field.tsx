'use client';

import { Combobox } from '@base-ui/react/combobox';
import { Check, ChevronDown, X } from 'lucide-react';
import { useT } from '@/lib/i18n/client';
import { searchText } from '@/lib/text/normalize';
import { cx } from './cx';
import { Field, inputClass, type FieldInfo } from './field';
import { itemClass, popupClass } from './popup';

export type Option = { value: string; label: string };

type ComboboxFieldProps = FieldInfo & {
  options: readonly Option[];
  defaultValue?: string;
  placeholder?: string;
  required?: boolean;
  disabled?: boolean;
  onChange?: (value: string | null) => void;
};

const sideButton = 'flex w-control items-center justify-center text-secondary hover:text-primary';

/** Type to find one item of a list. Finds «علیرضا» also for «علي‌رضا». Sends the value. */
export function ComboboxField(props: ComboboxFieldProps) {
  const { name, label, hint, error, options, defaultValue, placeholder, required } = props;
  const t = useT();
  return (
    <Field {...{ name, label, hint, error, required }}>
      {({ id, name: fieldName, ...aria }) => (
        <Combobox.Root
          items={options as Option[]}
          name={fieldName}
          disabled={props.disabled}
          defaultValue={options.find((option) => option.value === defaultValue) ?? null}
          onValueChange={(option) => props.onChange?.(option?.value ?? null)}
          filter={(option, query) => searchText(option.label).includes(searchText(query))}
        >
          <Combobox.InputGroup className="relative">
            <Combobox.Input
              id={id}
              {...aria}
              placeholder={placeholder}
              className={cx(inputClass, 'pe-22')}
            />
            <div className="absolute inset-y-0 end-0 flex">
              <Combobox.Clear aria-label={t('ui.combobox.clear')} className={sideButton}>
                <X aria-hidden className="size-4" />
              </Combobox.Clear>
              <Combobox.Trigger aria-label={t('ui.combobox.open')} className={sideButton}>
                <ChevronDown aria-hidden className="size-5" />
              </Combobox.Trigger>
            </div>
          </Combobox.InputGroup>
          <Combobox.Portal>
            <Combobox.Positioner sideOffset={4} className="z-50">
              <Combobox.Popup className={cx(popupClass, 'w-(--anchor-width)')}>
                <Combobox.Empty>
                  <p className="px-3 py-2 text-sm text-secondary">{t('ui.combobox.empty')}</p>
                </Combobox.Empty>
                <Combobox.List className="max-h-[min(20rem,var(--available-height))] overflow-y-auto overscroll-contain">
                  {(option: Option) => (
                    <Combobox.Item key={option.value} value={option} className={itemClass}>
                      <span className="grow">{option.label}</span>
                      <Combobox.ItemIndicator>
                        <Check aria-hidden className="size-4 text-accent" />
                      </Combobox.ItemIndicator>
                    </Combobox.Item>
                  )}
                </Combobox.List>
              </Combobox.Popup>
            </Combobox.Positioner>
          </Combobox.Portal>
        </Combobox.Root>
      )}
    </Field>
  );
}
