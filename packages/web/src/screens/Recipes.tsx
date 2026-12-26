import {
  adviseRecipes,
  countIngredients,
  formatMinutes,
  missingShortText,
  normalizeName,
  rescuedText,
  type Advice,
  type Recipe,
  type RecipeList,
} from '@doeshka/core';
import { useState } from 'react';
import { LoadError, Loading, Message } from '../ui/Message';
import type { Resource } from '../useResource';

interface RecipesProps {
  recipes: Resource<RecipeList>;
  onAdd: () => void;
  onOpen: (id: number) => void;
}

export function Recipes({ recipes, onAdd, onOpen }: RecipesProps) {
  const [query, setQuery] = useState('');

  if (!recipes.data) {
    return recipes.error ? <LoadError error={recipes.error} onRetry={recipes.reload} /> : <Loading />;
  }
  const { items } = recipes.data;
  if (items.length === 0) {
    return (
      <Message
        title="Рецептов пока нет"
        text="Добавьте рецепт, и здесь будет видно, какие продукты для него уже есть, а каких не хватает."
        action={{ label: 'Добавить рецепт', run: onAdd }}
      />
    );
  }

  const needle = normalizeName(query);
  const found = items.filter((recipe) =>
    [recipe.title, ...recipe.ingredients.map((ingredient) => ingredient.product.name)].some((text) =>
      normalizeName(text).includes(needle),
    ),
  );
  // Suggestions get in the way of a search: the user already knows what to look for.
  const advice = needle === '' ? adviseRecipes(items) : [];
  return (
    <>
      <h1>Рецепты</h1>
      {recipes.error && (
        <div className="banner" role="alert">
          <span>Не удалось обновить список.</span>
          <button type="button" onClick={() => void recipes.reload()}>
            Повторить
          </button>
        </div>
      )}
      <input
        type="search"
        className="search"
        aria-label="Поиск рецепта"
        placeholder="Название или продукт"
        value={query}
        onChange={(event) => setQuery(event.target.value)}
      />
      {advice.length > 0 && (
        <section className="group today advice">
          <h2>Спасаем продукты</h2>
          <ul className="list">
            {advice.map((item) => (
              <li key={item.recipe.id}>
                <button type="button" className="row" onClick={() => onOpen(item.recipe.id)}>
                  <AdviceSummary advice={item} />
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}
      {advice.length > 0 && <h2 className="list-title">Все рецепты</h2>}
      {found.length > 0 ? (
        <ul className="list">
          {found.map((recipe) => (
            <li key={recipe.id}>
              <button type="button" className="row" onClick={() => onOpen(recipe.id)}>
                <RecipeSummary recipe={recipe} />
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <p className="group-note">Ничего не нашлось.</p>
      )}
      <div className="bottom-action">
        <button type="button" className="button" onClick={onAdd}>
          Добавить рецепт
        </button>
      </div>
    </>
  );
}

/** "есть 4 из 5" or "всё есть" */
export function countText(recipe: Recipe): string {
  const { have, total } = countIngredients(recipe.ingredients);
  return have === total ? 'всё есть' : `есть ${have} из ${total}`;
}

function AdviceSummary({ advice }: { advice: Advice<Recipe> }) {
  const { recipe, missing } = advice;
  return (
    <>
      <span className="row-title">{recipe.title}</span>
      <span className="row-date">{rescuedText(advice)}</span>
      <span className="row-details">
        {[missingShortText(missing), recipe.cookMinutes !== null && formatMinutes(recipe.cookMinutes)].filter(Boolean).join(' · ')}
      </span>
    </>
  );
}

function RecipeSummary({ recipe }: { recipe: Recipe }) {
  const missing = recipe.ingredients.filter((item) => item.status === 'missing' && !item.isOptional);
  return (
    <>
      <span className="row-title">{recipe.title}</span>
      <span className="row-details">
        {[countText(recipe), recipe.cookMinutes !== null && formatMinutes(recipe.cookMinutes)].filter(Boolean).join(' · ')}
      </span>
      {missing.length > 0 && (
        <span className="row-details">{missingShortText(missing)}</span>
      )}
    </>
  );
}
