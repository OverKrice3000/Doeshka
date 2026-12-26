import {
  addDays,
  addMonths,
  CATEGORIES,
  CATEGORY_LABELS,
  computeExpiry,
  EXPIRES_BEFORE_PURCHASE,
  formatDate,
  formatDays,
  isoDateSchema,
  lotCreateSchema,
  OPENED_BEFORE_PURCHASE,
  PLACE_LABELS,
  PLACES,
  todayIn,
  UNIT_LABELS,
  UNITS,
  type Category,
  type IsoDate,
  type Lot,
  type LotCreate,
  type Product,
  type Settings,
} from '@doeshka/core';
import { useState } from 'react';
import { api, errorText } from '../api';
import { useBackButton } from '../telegram';
import type { Notify } from '../types';
import { Choice, Field, numberText, parseNumber, Select } from '../ui/Field';
import { ProductInput } from '../ui/ProductInput';

const EXPIRY_PRESETS: { label: string; apply: (from: IsoDate) => IsoDate }[] = [
  { label: '+3 дня', apply: (from) => addDays(from, 3) },
  { label: '+неделя', apply: (from) => addDays(from, 7) },
  { label: '+месяц', apply: (from) => addMonths(from, 1) },
];

interface LotFormProps {
  /** Absent for a new purchase. */
  lot: Lot | undefined;
  settings: Settings;
  notify: Notify;
  onClose: () => void;
}

type Errors = Partial<Record<'product' | 'quantity' | 'note' | 'purchasedOn' | 'expiresOn' | 'openedOn', string>>;

export function LotForm(props: LotFormProps) {
  // A new key clears the form after "Сохранить и добавить ещё".
  const [round, setRound] = useState(0);
  useBackButton(props.onClose);
  return <LotFields key={round} {...props} onAddAnother={() => setRound((value) => value + 1)} />;
}

function LotFields({ lot, settings, notify, onClose, onAddAnother }: LotFormProps & { onAddAnother: () => void }) {
  const [today] = useState(() => todayIn(settings.timezone, new Date()));
  const [name, setName] = useState('');
  const [product, setProduct] = useState<Product | null>(lot?.product ?? null);
  const [category, setCategory] = useState<Category>('other');
  const [note, setNote] = useState(lot?.note ?? '');
  const [quantity, setQuantity] = useState(numberText(lot?.quantity ?? 1));
  const [unit, setUnit] = useState(lot?.unit ?? 'pcs');
  const [place, setPlace] = useState(lot?.place ?? 'fridge');
  const [purchasedOn, setPurchasedOn] = useState(lot?.purchasedOn ?? today);
  const [expiresOn, setExpiresOn] = useState(lot?.expiresOn ?? '');
  const [openedOn, setOpenedOn] = useState(lot?.openedOn ?? '');
  // Until the expiry date is entered by hand, it follows the purchase date and the product.
  const [isExpiryManual, setExpiryManual] = useState(lot !== undefined);
  const [errors, setErrors] = useState<Errors>({});
  const [failure, setFailure] = useState('');
  const [saving, setSaving] = useState(false);

  const isDate = (value: string) => isoDateSchema.safeParse(value).success;

  const pick = (next: Product) => {
    setProduct(next);
    setName(next.name);
    setUnit(next.defaultUnit);
    setPlace(next.defaultPlace);
    setErrors({});
    if (!isExpiryManual && next.defaultShelfDays !== null && isDate(purchasedOn)) {
      setExpiresOn(addDays(purchasedOn, next.defaultShelfDays));
    }
  };

  const unpick = () => {
    setProduct(null);
    if (!isExpiryManual) setExpiresOn('');
  };

  const changePurchase = (value: string) => {
    setPurchasedOn(value);
    if (!isExpiryManual && product && product.defaultShelfDays !== null && isDate(value)) {
      setExpiresOn(addDays(value, product.defaultShelfDays));
    }
  };

  const changeExpiry = (value: string) => {
    setExpiresOn(value);
    setExpiryManual(true);
  };

  const preview =
    isDate(purchasedOn) && isDate(expiresOn) && expiresOn >= purchasedOn
      ? computeExpiry(
          {
            purchasedOn,
            expiresOn,
            openedOn: isDate(openedOn) ? openedOn : null,
            afterOpenDays: product?.afterOpenDays ?? null,
            productBufferDays: product?.bufferDays ?? null,
          },
          settings,
          today,
        )
      : null;

  const save = async (addAnother: boolean) => {
    const values = {
      product: product ? { id: product.id } : { name, category },
      note,
      quantity: parseNumber(quantity),
      unit,
      place,
      purchasedOn,
      expiresOn,
    } satisfies LotCreate;
    const found = validate(values, name, product !== null, openedOn);
    setErrors(found);
    setFailure('');
    if (Object.keys(found).length > 0) return;

    setSaving(true);
    try {
      if (lot) {
        const { product: _product, ...patch } = values;
        await api.updateLot(lot.id, { ...patch, openedOn: openedOn || null });
        notify({ text: `${lot.product.name}: сохранено` });
        onClose();
      } else {
        const created = await api.createLot(values);
        notify({ text: `${created.product.name}: добавлено, съесть до ${formatDate(created.useBy, today)}` });
        if (addAnother) onAddAnother();
        else onClose();
      }
    } catch (error) {
      // The form stays on screen with everything the user entered.
      setFailure(errorText(error));
      setSaving(false);
    }
  };

  return (
    <form
      className="form"
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        void save(false);
      }}
    >
      <h1>{lot ? lot.product.name : 'Новая покупка'}</h1>

      {!lot && (
        <div className="card">
          <ProductInput autoFocus name={name} product={product} error={errors.product} onName={setName} onPick={pick} onUnpick={unpick} />
          {!product && name.trim() !== '' && (
            <Field label="Категория нового продукта">
              {(field) => <Select {...field} options={CATEGORIES} labels={CATEGORY_LABELS} value={category} onChange={setCategory} />}
            </Field>
          )}
        </div>
      )}

      <div className="card">
        <Field
          label="Годен до"
          error={errors.expiresOn}
          hint={
            preview && (
              <span className={`preview ${preview.state}`}>
                {preview.state === 'expired'
                  ? 'Срок уже вышел'
                  : `Съесть до ${formatDate(preview.useBy, today)}` +
                    (preview.daysLeft > 0 ? `, осталось ${formatDays(preview.daysLeft)}` : ' — лучше сегодня')}
              </span>
            )
          }
        >
          {(field) => <input {...field} type="date" value={expiresOn} onChange={(event) => changeExpiry(event.target.value)} />}
        </Field>
        <div className="presets">
          {EXPIRY_PRESETS.map((preset) => (
            <button key={preset.label} type="button" disabled={!isDate(purchasedOn)} onClick={() => changeExpiry(preset.apply(purchasedOn))}>
              {preset.label}
            </button>
          ))}
        </div>
        <Field label="Куплено" error={errors.purchasedOn}>
          {(field) => <input {...field} type="date" value={purchasedOn} onChange={(event) => changePurchase(event.target.value)} />}
        </Field>
        {lot && (
          <Field
            label="Вскрыто"
            error={errors.openedOn}
            hint={
              openedOn && product?.afterOpenDays === null
                ? 'На срок не влияет: в настройках продукта не указано, сколько он хранится после вскрытия.'
                : undefined
            }
          >
            {(field) => (
              <div className="with-button">
                <input {...field} type="date" value={openedOn} onChange={(event) => setOpenedOn(event.target.value)} />
                {openedOn && (
                  <button type="button" onClick={() => setOpenedOn('')}>
                    Не вскрыто
                  </button>
                )}
              </div>
            )}
          </Field>
        )}
      </div>

      <div className="card">
        <Choice label="Где лежит" options={PLACES} labels={PLACE_LABELS} value={place} onChange={setPlace} />
        <Field label="Количество" error={errors.quantity}>
          {(field) => (
            <div className="quantity">
              <input {...field} type="text" inputMode="decimal" value={quantity} onChange={(event) => setQuantity(event.target.value)} />
              <Select aria-label="Единица" options={UNITS} labels={UNIT_LABELS} value={unit} onChange={setUnit} />
            </div>
          )}
        </Field>
        <Field label="Заметка" error={errors.note}>
          {(field) => (
            <input {...field} type="text" placeholder="Марка, жирность" value={note} onChange={(event) => setNote(event.target.value)} />
          )}
        </Field>
      </div>

      {failure && (
        <p className="failure" role="alert">
          {failure}
        </p>
      )}
      <button type="submit" className="button" disabled={saving}>
        {saving ? 'Сохраняю…' : 'Сохранить'}
      </button>
      {!lot && (
        <button type="button" className="button secondary" disabled={saving} onClick={() => void save(true)}>
          Сохранить и добавить ещё
        </button>
      )}
      <button type="button" className="button plain" onClick={onClose}>
        Отмена
      </button>
    </form>
  );
}

function validate(values: LotCreate, name: string, hasProduct: boolean, openedOn: string): Errors {
  const errors: Errors = {};
  if (!hasProduct && !name.trim()) errors.product = 'Введите название';
  if (!values.expiresOn) errors.expiresOn = 'Укажите срок годности';
  const result = lotCreateSchema.safeParse(values);
  for (const issue of result.error?.issues ?? []) {
    const field = issue.path[0] as keyof Errors;
    errors[field] ??= field === 'product' ? 'Название должно быть не длиннее 80 символов' : issue.message;
  }
  // Zod checks the order of dates only when all fields are valid, but the hint is more useful right away.
  if (!errors.expiresOn && !errors.purchasedOn && values.expiresOn < values.purchasedOn) errors.expiresOn = EXPIRES_BEFORE_PURCHASE;
  if (openedOn && openedOn < values.purchasedOn) errors.openedOn = OPENED_BEFORE_PURCHASE;
  return errors;
}
