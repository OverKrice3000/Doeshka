import {
  CATEGORIES,
  CATEGORY_LABELS,
  PLACE_LABELS,
  PLACES,
  productCreateSchema,
  UNIT_LABELS,
  UNITS,
  type Product,
  type Settings,
} from '@doeshka/core';
import { useState } from 'react';
import { api, errorText } from '../api';
import { useBackButton } from '../telegram';
import type { Notify } from '../types';
import { Choice, Field, numberText, parseNumber, Select } from '../ui/Field';
import { Sheet } from '../ui/Sheet';

type DaysField = 'defaultShelfDays' | 'afterOpenDays' | 'bufferDays';

const daysFields = (settings: Settings): { field: DaysField; label: string; hint: string }[] => [
  { field: 'defaultShelfDays', label: 'Обычный срок хранения, дней', hint: 'Подставляется в новую покупку.' },
  { field: 'afterOpenDays', label: 'Хранится после вскрытия, дней', hint: 'Если пусто, вскрытие на срок не влияет.' },
  {
    field: 'bufferDays',
    label: 'Запас до срока, дней',
    hint:
      `Если пусто, рассчитывается сам: ${settings.bufferPercent}% срока, ` +
      `не меньше ${settings.bufferMinDays} и не больше ${settings.bufferMaxDays}.`,
  },
];

interface ProductFormProps {
  /** Absent for a new product. */
  product: Product | undefined;
  settings: Settings;
  notify: Notify;
  onClose: () => void;
}

export function ProductForm({ product, settings, notify, onClose }: ProductFormProps) {
  const [name, setName] = useState(product?.name ?? '');
  const [category, setCategory] = useState(product?.category ?? 'other');
  const [unit, setUnit] = useState(product?.defaultUnit ?? 'pcs');
  const [place, setPlace] = useState(product?.defaultPlace ?? 'fridge');
  const [isStaple, setStaple] = useState(product?.isStaple ?? false);
  const [days, setDays] = useState<Record<DaysField, string>>({
    defaultShelfDays: numberText(product?.defaultShelfDays ?? null),
    afterOpenDays: numberText(product?.afterOpenDays ?? null),
    bufferDays: numberText(product?.bufferDays ?? null),
  });
  const [errors, setErrors] = useState<Partial<Record<string, string>>>({});
  const [failure, setFailure] = useState('');
  const [busy, setBusy] = useState(false);
  const [confirming, setConfirming] = useState(false);
  useBackButton(onClose);

  const run = async (action: () => Promise<unknown>, done: string) => {
    setBusy(true);
    setFailure('');
    try {
      await action();
      notify({ text: done });
      onClose();
    } catch (error) {
      setFailure(errorText(error));
      setBusy(false);
    }
  };

  const save = () => {
    const toDays = (text: string) => (text.trim() ? parseNumber(text) : null);
    const result = productCreateSchema.safeParse({
      name,
      category,
      defaultUnit: unit,
      defaultPlace: place,
      isStaple,
      defaultShelfDays: toDays(days.defaultShelfDays),
      afterOpenDays: toDays(days.afterOpenDays),
      bufferDays: toDays(days.bufferDays),
    });
    setErrors(Object.fromEntries((result.error?.issues ?? []).map((issue) => [String(issue.path[0]), issue.message])));
    if (!result.success) return;
    void run(
      () => (product ? api.updateProduct(product.id, result.data) : api.createProduct(result.data)),
      `${result.data.name}: сохранено`,
    );
  };

  return (
    <form
      className="form"
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        save();
      }}
    >
      <h1>{product ? product.name : 'Новый продукт'}</h1>
      <div className="card">
        <Field label="Название" error={errors.name}>
          {(field) => <input {...field} type="text" autoComplete="off" value={name} onChange={(event) => setName(event.target.value)} />}
        </Field>
        <Field label="Категория">
          {(field) => <Select {...field} options={CATEGORIES} labels={CATEGORY_LABELS} value={category} onChange={setCategory} />}
        </Field>
        <Field label="Единица">
          {(field) => <Select {...field} options={UNITS} labels={UNIT_LABELS} value={unit} onChange={setUnit} />}
        </Field>
        <Choice label="Обычно лежит" options={PLACES} labels={PLACE_LABELS} value={place} onChange={setPlace} />
      </div>
      <div className="card">
        {daysFields(settings).map(({ field: key, label, hint }) => (
          <Field key={key} label={label} hint={hint} error={errors[key]}>
            {(field) => (
              <input
                {...field}
                type="text"
                inputMode="numeric"
                value={days[key]}
                onChange={(event) => setDays((current) => ({ ...current, [key]: event.target.value }))}
              />
            )}
          </Field>
        ))}
      </div>
      <div className="card">
        <label className="switch">
          <span>
            Всегда есть дома
            <small>Соль, масло: в рецептах такой продукт считается имеющимся.</small>
          </span>
          <input type="checkbox" role="switch" checked={isStaple} onChange={(event) => setStaple(event.target.checked)} />
        </label>
      </div>
      {failure && (
        <p className="failure" role="alert">
          {failure}
        </p>
      )}
      <button type="submit" className="button" disabled={busy}>
        {busy ? 'Сохраняю…' : 'Сохранить'}
      </button>
      {product && (
        <button type="button" className="button plain danger" disabled={busy} onClick={() => setConfirming(true)}>
          Удалить продукт
        </button>
      )}
      <button type="button" className="button plain" onClick={onClose}>
        Отмена
      </button>
      {product && confirming && (
        <Sheet title={`Удалить «${product.name}»?`} onClose={() => setConfirming(false)}>
          <button
            type="button"
            className="sheet-action danger"
            onClick={() => {
              setConfirming(false);
              void run(() => api.deleteProduct(product.id), `${product.name}: удалено`);
            }}
          >
            Удалить
          </button>
        </Sheet>
      )}
    </form>
  );
}
