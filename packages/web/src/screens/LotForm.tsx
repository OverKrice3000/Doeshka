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
  normalizeName,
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
  type ProductSuggest,
  type Settings,
} from '@doeshka/core';
import { useEffect, useRef, useState } from 'react';
import { api, errorText } from '../api';
import { useBackButton } from '../telegram';
import type { Notify } from '../types';
import { Choice, Field, numberText, parseNumber, Select } from '../ui/Field';

const SUGGEST_DELAY_MS = 150;

const EXPIRY_PRESETS: { label: string; apply: (from: IsoDate) => IsoDate }[] = [
  { label: '+3 дня', apply: (from) => addDays(from, 3) },
  { label: '+неделя', apply: (from) => addDays(from, 7) },
  { label: '+месяц', apply: (from) => addMonths(from, 1) },
];

interface LotFormProps {
  /** Нет — новая покупка. */
  lot: Lot | undefined;
  settings: Settings;
  notify: Notify;
  onClose: () => void;
}

type Errors = Partial<Record<'product' | 'quantity' | 'note' | 'purchasedOn' | 'expiresOn' | 'openedOn', string>>;

export function LotForm(props: LotFormProps) {
  // Новый ключ очищает форму после «Сохранить и добавить ещё».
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
  // Пока срок не введён вручную, он следует за датой покупки и продуктом.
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
      // Форма остаётся на экране со всеми введёнными данными.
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
          <ProductInput name={name} product={product} error={errors.product} onName={setName} onPick={pick} onUnpick={unpick} />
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
  // Zod проверяет порядок дат, только когда все поля верны, а подсказать о нём лучше сразу.
  if (!errors.expiresOn && !errors.purchasedOn && values.expiresOn < values.purchasedOn) errors.expiresOn = EXPIRES_BEFORE_PURCHASE;
  if (openedOn && openedOn < values.purchasedOn) errors.openedOn = OPENED_BEFORE_PURCHASE;
  return errors;
}

interface ProductInputProps {
  name: string;
  product: Product | null;
  error: string | undefined;
  onName: (name: string) => void;
  onPick: (product: Product) => void;
  onUnpick: () => void;
}

function ProductInput({ name, product, error, onName, onPick, onUnpick }: ProductInputProps) {
  const input = useRef<HTMLInputElement>(null);
  const [isOpen, setOpen] = useState(false);
  const [suggest, setSuggest] = useState<ProductSuggest | null>(null);

  useEffect(() => {
    input.current?.focus();
  }, []);

  useEffect(() => {
    if (!isOpen || product) return;
    let current = true;
    const timer = setTimeout(() => {
      // Без подсказок можно обойтись: название всё равно сохранится.
      api.suggest(name).then(
        (result) => current && setSuggest(result),
        () => current && setSuggest(null),
      );
    }, SUGGEST_DELAY_MS);
    return () => {
      current = false;
      clearTimeout(timer);
    };
  }, [name, isOpen, product]);

  const pick = (next: Product) => {
    onPick(next);
    setOpen(false);
    input.current?.blur();
  };

  // Полное совпадение выбирается само, даже если не нажать на подсказку.
  const finish = () => {
    setOpen(false);
    if (product) return;
    if (!name.trim()) return;
    // Подсказки могли не успеть загрузиться, поэтому спрашиваем ещё раз.
    api.suggest(name).then(
      ({ items }) => {
        const exact = items.find((item) => normalizeName(item.name) === normalizeName(name));
        if (exact && input.current?.value === name) onPick(exact);
      },
      () => undefined,
    );
  };

  const showList = isOpen && !product && suggest !== null && (suggest.items.length > 0 || suggest.canCreate);
  return (
    <div className="suggest">
      <Field label="Продукт" error={error} hint={product ? CATEGORY_LABELS[product.category] : undefined}>
        {(field) => (
          <input
            {...field}
            ref={input}
            type="text"
            autoComplete="off"
            enterKeyHint="done"
            placeholder="Например, молоко"
            value={name}
            onFocus={() => setOpen(true)}
            onBlur={finish}
            onKeyDown={(event) => {
              if (event.key === 'Enter') {
                event.preventDefault();
                event.currentTarget.blur();
              }
            }}
            onChange={(event) => {
              onName(event.target.value);
              setOpen(true);
              if (product) onUnpick();
            }}
          />
        )}
      </Field>
      {showList && (
        // preventDefault не даёт полю потерять фокус раньше, чем сработает нажатие.
        <ul className="suggest-list" onPointerDown={(event) => event.preventDefault()} onMouseDown={(event) => event.preventDefault()}>
          {suggest.items.map((item) => (
            <li key={item.id}>
              <button type="button" tabIndex={-1} onClick={() => pick(item)}>
                {item.name}
              </button>
            </li>
          ))}
          {suggest.canCreate && name.trim() !== '' && (
            <li>
              <button type="button" tabIndex={-1} className="create" onClick={() => input.current?.blur()}>
                Создать «{name.trim()}»
              </button>
            </li>
          )}
        </ul>
      )}
    </div>
  );
}
