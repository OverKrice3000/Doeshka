import {
  CATEGORIES,
  CATEGORY_LABELS,
  RECIPE_UNIT_LABELS,
  RECIPE_UNITS,
  recipeCreateSchema,
  type Category,
  type Product,
  type Recipe,
  type RecipeCreate,
  type RecipeUnit,
} from '@doeshka/core';
import { useState } from 'react';
import { api, errorText } from '../api';
import { useBackButton, useClosingConfirmation } from '../telegram';
import type { Notify } from '../types';
import { Field, numberText, parseNumber, Select } from '../ui/Field';
import { ProductInput } from '../ui/ProductInput';
import { Sheet } from '../ui/Sheet';

interface Row {
  key: number;
  name: string;
  product: Product | null;
  category: Category;
  quantity: string;
  unit: RecipeUnit;
  isOptional: boolean;
}

const emptyRow = (key: number): Row => ({
  key,
  name: '',
  product: null,
  category: 'other',
  quantity: '',
  unit: 'pcs',
  isOptional: false,
});

const isBlank = (row: Row) => !row.product && !row.name.trim() && !row.quantity.trim();
const optionalNumber = (text: string) => (text.trim() ? parseNumber(text) : null);
/** Links are often copied without "https://". */
const toUrl = (text: string) => (/^[a-z]+:/i.test(text) ? text : `https://${text}`);

interface RecipeFormProps {
  /** Absent for a new recipe. */
  recipe: Recipe | undefined;
  notify: Notify;
  onSaved: (id: number) => Promise<void>;
  onDeleted: () => void;
  onClose: () => void;
}

export function RecipeForm({ recipe, notify, onSaved, onDeleted, onClose }: RecipeFormProps) {
  const [fields, setFields] = useState({
    title: recipe?.title ?? '',
    servings: numberText(recipe?.servings ?? null),
    cookMinutes: numberText(recipe?.cookMinutes ?? null),
    sourceUrl: recipe?.sourceUrl ?? '',
    instructions: recipe?.instructions ?? '',
  });
  const [rows, setRows] = useState<Row[]>(
    () =>
      recipe?.ingredients.map(({ product, quantity, unit, isOptional }, key) => ({
        ...emptyRow(key),
        name: product.name,
        product,
        quantity: numberText(quantity),
        unit,
        isOptional,
      })) ?? [emptyRow(0)],
  );
  // Only a row added with the button gets focus.
  const [addedKey, setAddedKey] = useState<number | null>(null);
  const [initial] = useState(() => JSON.stringify([fields, rows]));
  const [errors, setErrors] = useState<Partial<Record<string, string>>>({});
  const [failure, setFailure] = useState('');
  const [busy, setBusy] = useState(false);
  const [question, setQuestion] = useState<'leave' | 'delete' | null>(null);

  const isDirty = JSON.stringify([fields, rows]) !== initial;
  const leave = () => (isDirty ? setQuestion('leave') : onClose());
  useBackButton(leave);
  useClosingConfirmation(isDirty);

  const setField = (patch: Partial<typeof fields>) => setFields((current) => ({ ...current, ...patch }));
  const setRow = (key: number, patch: Partial<Row>) =>
    setRows((current) => current.map((row) => (row.key === key ? { ...row, ...patch } : row)));
  const addRow = () => {
    const key = Math.max(-1, ...rows.map((row) => row.key)) + 1;
    setRows([...rows, emptyRow(key)]);
    setAddedKey(key);
  };

  const run = async (action: () => Promise<void>) => {
    setBusy(true);
    setFailure('');
    try {
      await action();
    } catch (error) {
      // The form stays on screen with everything the user entered.
      setFailure(errorText(error));
      setBusy(false);
    }
  };

  const save = () => {
    const filled = rows.filter((row) => !isBlank(row));
    const values = {
      title: fields.title,
      instructions: fields.instructions,
      servings: optionalNumber(fields.servings),
      cookMinutes: optionalNumber(fields.cookMinutes),
      sourceUrl: fields.sourceUrl.trim() ? toUrl(fields.sourceUrl.trim()) : null,
      ingredients: filled.map(({ product, name, category, quantity, unit, isOptional }) => ({
        product: product ? { id: product.id } : { name, category },
        quantity: optionalNumber(quantity),
        unit,
        isOptional,
      })),
    } satisfies RecipeCreate;

    const found: Partial<Record<string, string>> = {};
    for (const { path, message } of recipeCreateSchema.safeParse(values).error?.issues ?? []) {
      const row = path[0] === 'ingredients' && typeof path[1] === 'number' ? filled[path[1]] : undefined;
      if (!row) found[String(path[0])] ??= message;
      else if (path[2] === 'product') found[`${row.key}.product`] = 'Введите название, не длиннее 80 символов';
      else found[`${row.key}.${String(path[2])}`] ??= message;
    }
    setErrors(found);
    setFailure(Object.keys(found).length > 0 ? 'Проверьте отмеченные поля.' : '');
    if (Object.keys(found).length > 0) return;

    void run(async () => {
      const saved = await (recipe ? api.updateRecipe(recipe.id, values) : api.createRecipe(values));
      await onSaved(saved.id);
      notify({ text: `${saved.title}: сохранено` });
    });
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
      <h1>{recipe ? recipe.title : 'Новый рецепт'}</h1>
      <div className="card">
        <Field label="Название" error={errors.title}>
          {(field) => (
            <input {...field} type="text" autoComplete="off" value={fields.title} onChange={(event) => setField({ title: event.target.value })} />
          )}
        </Field>
        <div className="pair">
          <Field label="Порций" error={errors.servings}>
            {(field) => (
              <input
                {...field}
                type="text"
                inputMode="numeric"
                value={fields.servings}
                onChange={(event) => setField({ servings: event.target.value })}
              />
            )}
          </Field>
          <Field label="Готовить, минут" error={errors.cookMinutes}>
            {(field) => (
              <input
                {...field}
                type="text"
                inputMode="numeric"
                value={fields.cookMinutes}
                onChange={(event) => setField({ cookMinutes: event.target.value })}
              />
            )}
          </Field>
        </div>
      </div>

      {rows.map((row, index) => (
        <div key={row.key} className="card" role="group" aria-label={`Ингредиент ${index + 1}`}>
          <div className="ingredient-head">
            <span>Ингредиент {index + 1}</span>
            {rows.length > 1 && (
              <button type="button" onClick={() => setRows(rows.filter((other) => other.key !== row.key))}>
                Убрать
              </button>
            )}
          </div>
          <ProductInput
            autoFocus={row.key === addedKey}
            name={row.name}
            product={row.product}
            error={errors[`${row.key}.product`]}
            onName={(name) => setRow(row.key, { name })}
            onPick={(product) =>
              setRow(row.key, { product, name: product.name, ...(!row.quantity.trim() && { unit: product.defaultUnit }) })
            }
            onUnpick={() => setRow(row.key, { product: null })}
          />
          {!row.product && row.name.trim() !== '' && (
            <Field label="Категория нового продукта">
              {(field) => (
                <Select
                  {...field}
                  options={CATEGORIES}
                  labels={CATEGORY_LABELS}
                  value={row.category}
                  onChange={(category) => setRow(row.key, { category })}
                />
              )}
            </Field>
          )}
          <Field label="Количество" error={errors[`${row.key}.quantity`]}>
            {(field) => (
              <div className="quantity">
                <input
                  {...field}
                  type="text"
                  inputMode="decimal"
                  placeholder="По вкусу"
                  value={row.quantity}
                  onChange={(event) => setRow(row.key, { quantity: event.target.value })}
                />
                <Select
                  aria-label="Единица"
                  options={RECIPE_UNITS}
                  labels={RECIPE_UNIT_LABELS}
                  value={row.unit}
                  onChange={(unit) => setRow(row.key, { unit })}
                />
              </div>
            )}
          </Field>
          <label className="switch">
            <span>По желанию</span>
            <input
              type="checkbox"
              role="switch"
              checked={row.isOptional}
              onChange={(event) => setRow(row.key, { isOptional: event.target.checked })}
            />
          </label>
        </div>
      ))}
      {errors.ingredients && <p className="failure">{errors.ingredients}</p>}
      <button type="button" className="button secondary" onClick={addRow}>
        Добавить ингредиент
      </button>

      <div className="card">
        <Field label="Как готовить" error={errors.instructions}>
          {(field) => <textarea {...field} value={fields.instructions} onChange={(event) => setField({ instructions: event.target.value })} />}
        </Field>
        <Field label="Ссылка на источник" error={errors.sourceUrl}>
          {(field) => (
            <input
              {...field}
              type="text"
              inputMode="url"
              autoCapitalize="none"
              autoComplete="off"
              value={fields.sourceUrl}
              onChange={(event) => setField({ sourceUrl: event.target.value })}
            />
          )}
        </Field>
      </div>

      {failure && (
        <p className="failure" role="alert">
          {failure}
        </p>
      )}
      <button type="submit" className="button" disabled={busy}>
        {busy ? 'Сохраняю…' : 'Сохранить'}
      </button>
      {recipe && (
        <button type="button" className="button plain danger" disabled={busy} onClick={() => setQuestion('delete')}>
          Удалить рецепт
        </button>
      )}
      <button type="button" className="button plain" onClick={leave}>
        Отмена
      </button>

      {question === 'leave' && (
        <Sheet title="Выйти без сохранения?" onClose={() => setQuestion(null)}>
          <button type="button" className="sheet-action danger" onClick={onClose}>
            Выйти
          </button>
        </Sheet>
      )}
      {recipe && question === 'delete' && (
        <Sheet title={`Удалить «${recipe.title}»?`} onClose={() => setQuestion(null)}>
          <button
            type="button"
            className="sheet-action danger"
            onClick={() => {
              setQuestion(null);
              void run(async () => {
                await api.deleteRecipe(recipe.id);
                notify({ text: `${recipe.title}: удалено` });
                onDeleted();
              });
            }}
          >
            Удалить
          </button>
        </Sheet>
      )}
    </form>
  );
}
