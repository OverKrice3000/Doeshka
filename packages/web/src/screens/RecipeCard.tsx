import {
  formatAmount,
  formatDate,
  formatMinutes,
  formatStock,
  missingText,
  plural,
  type Ingredient,
  type IsoDate,
  type Lot,
  type Recipe,
  type RecipeList,
} from '@doeshka/core';
import { useState } from 'react';
import { api, errorText } from '../api';
import { useBackButton, webApp } from '../telegram';
import type { Notify } from '../types';
import { copyText } from '../ui/clipboard';
import { LoadError, Loading, Message } from '../ui/Message';
import { Sheet } from '../ui/Sheet';
import type { Resource } from '../useResource';
import { countText } from './Recipes';

interface RecipeCardProps {
  id: number;
  recipes: Resource<RecipeList>;
  notify: Notify;
  onEdit: (recipe: Recipe) => void;
  onClose: () => void;
}

export function RecipeCard({ id, recipes, notify, onEdit, onClose }: RecipeCardProps) {
  const [cooked, setCooked] = useState(false);
  useBackButton(onClose);

  if (!recipes.data) return recipes.error ? <LoadError error={recipes.error} onRetry={recipes.reload} /> : <Loading />;
  const recipe = recipes.data.items.find((item) => item.id === id);
  if (!recipe) {
    return <Message title="Рецепта больше нет" text="Возможно, его удалили." action={{ label: 'К рецептам', run: onClose }} />;
  }

  const missing = recipe.ingredients.filter((item) => item.status === 'missing');
  const have = recipe.ingredients.filter((item) => item.status !== 'missing');
  const lots = recipe.ingredients.flatMap((item) => item.lots);
  const meta = [
    recipe.cookMinutes !== null && formatMinutes(recipe.cookMinutes),
    recipe.servings !== null && `${recipe.servings} ${plural(recipe.servings, ['порция', 'порции', 'порций'])}`,
    countText(recipe),
  ];
  const copy = async () => {
    const isCopied = await copyText(missingText(recipe));
    notify({ text: isCopied ? 'Список скопирован' : 'Не получилось скопировать' });
  };

  return (
    <>
      <h1>{recipe.title}</h1>
      <p className="meta">{meta.filter(Boolean).join(' · ')}</p>

      {missing.length > 0 && (
        <section className="group missing">
          <h2>
            Не хватает <span>{missing.length}</span>
          </h2>
          <IngredientList items={missing} />
          <button type="button" className="button secondary" onClick={() => void copy()}>
            Скопировать список
          </button>
        </section>
      )}
      {have.length > 0 && (
        <section className="group">
          <h2>
            Есть <span>{have.length}</span>
          </h2>
          <IngredientList items={have} />
        </section>
      )}
      {(recipe.instructions || recipe.sourceUrl) && (
        <section className="group">
          <h2>Как готовить</h2>
          <div className="card">
            {recipe.instructions && <p className="instructions">{recipe.instructions}</p>}
            {recipe.sourceUrl && <SourceLink url={recipe.sourceUrl} />}
          </div>
        </section>
      )}

      <div className="actions">
        {lots.length > 0 && (
          <button type="button" className="button" onClick={() => setCooked(true)}>
            Приготовил
          </button>
        )}
        <button type="button" className="button secondary" onClick={() => onEdit(recipe)}>
          Изменить
        </button>
        <button type="button" className="button plain" onClick={onClose}>
          К рецептам
        </button>
      </div>

      {cooked && (
        <CookedSheet
          lots={lots}
          today={recipes.data.today}
          onClose={() => setCooked(false)}
          onDone={(finished) => {
            setCooked(false);
            void recipes.reload();
            notify(
              finished.length === 0
                ? { text: 'Приятного аппетита!' }
                : {
                    text: `Закончилось: ${finished.map((lot) => lot.product.name).join(', ')}`,
                    undo: () => Promise.all(finished.map((lot) => api.restoreLot(lot.id))),
                  },
            );
          }}
        />
      )}
    </>
  );
}

function IngredientList({ items }: { items: Ingredient[] }) {
  return (
    <ul className="list">
      {items.map((item) => (
        <li key={item.product.id}>
          <div className="row">
            <span className="row-title">
              {item.product.name}
              {item.isOptional && <span className="row-note"> по желанию</span>}
            </span>
            <span className="row-details">{describeIngredient(item)}</span>
          </div>
        </li>
      ))}
    </ul>
  );
}

function describeIngredient({ quantity, unit, status, lots, hasExpired }: Ingredient): string {
  const amount = formatAmount(quantity, unit);
  const parts = [amount ? `нужно ${amount}` : 'по вкусу'];
  if (status === 'have') parts.push(`есть ${formatStock(lots)}`);
  if (status === 'staple') parts.push('всегда есть дома');
  if (status === 'missing' && hasExpired) parts.push('в запасах просрочено');
  return parts.join(' · ');
}

function SourceLink({ url }: { url: string }) {
  return (
    <a
      href={url}
      target="_blank"
      rel="noreferrer"
      onClick={(event) => {
        if (!webApp) return;
        event.preventDefault();
        webApp.openLink(url);
      }}
    >
      {new URL(url).hostname}
    </a>
  );
}

interface CookedSheetProps {
  lots: Lot[];
  today: IsoDate;
  onClose: () => void;
  onDone: (finished: Lot[]) => void;
}

/** Списывать часть упаковки приложение не умеет, поэтому спрашивает только о том, что закончилось совсем. */
function CookedSheet({ lots, today, onClose, onDone }: CookedSheetProps) {
  const [selected, setSelected] = useState<ReadonlySet<number>>(new Set());
  const [failure, setFailure] = useState('');
  const [busy, setBusy] = useState(false);

  const toggle = (id: number) =>
    setSelected((current) => {
      const next = new Set(current);
      if (!next.delete(id)) next.add(id);
      return next;
    });

  const save = async () => {
    const finished = lots.filter((lot) => selected.has(lot.id));
    setBusy(true);
    setFailure('');
    try {
      // Повторная отметка безвредна, поэтому после сбоя можно просто нажать ещё раз.
      await Promise.all(finished.map((lot) => api.closeLot(lot.id, 'eaten')));
      onDone(finished);
    } catch (error) {
      setFailure(errorText(error));
      setBusy(false);
    }
  };

  return (
    <Sheet title="Что закончилось?" onClose={onClose}>
      <p className="sheet-note">Отмеченное уйдёт из запасов.</p>
      {lots.map((lot) => (
        <label key={lot.id} className="check-row">
          <input type="checkbox" checked={selected.has(lot.id)} onChange={() => toggle(lot.id)} />
          <span>
            {[lot.product.name, lot.note].filter(Boolean).join(' ')}
            <small>
              {formatStock([lot])} · срок {formatDate(lot.hardExpiry, today)}
            </small>
          </span>
        </label>
      ))}
      {failure && (
        <p className="failure" role="alert">
          {failure}
        </p>
      )}
      <button type="button" className="sheet-action accent" disabled={busy} onClick={() => void save()}>
        {selected.size > 0 ? 'Убрать отмеченное' : 'Ничего не закончилось'}
      </button>
    </Sheet>
  );
}
