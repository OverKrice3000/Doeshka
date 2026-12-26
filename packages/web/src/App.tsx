import type { Settings } from '@doeshka/core';
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { api, errorText } from './api';
import { LotForm } from './screens/LotForm';
import { ProductForm } from './screens/ProductForm';
import { RecipeCard } from './screens/RecipeCard';
import { RecipeForm } from './screens/RecipeForm';
import { Recipes } from './screens/Recipes';
import { SettingsScreen } from './screens/Settings';
import { SettingsForm } from './screens/SettingsForm';
import { Stock } from './screens/Stock';
import { webApp } from './telegram';
import type { Notice, Screen } from './types';
import { LoadError, Loading, Message } from './ui/Message';
import { useResource } from './useResource';

const NOTICE_MS = 6_000;

/** Screens with the bottom bar. The others open on top of them. */
const TABS: readonly Screen['name'][] = ['stock', 'recipes', 'settings'];

export function App() {
  if (!webApp) {
    return <Message title="Откройте в Telegram" text="Доешка работает внутри Telegram: нажмите кнопку в чате с ботом." />;
  }
  return <Session />;
}

function Session() {
  const settings = useResource(api.settings);
  if (settings.data) return <Main settings={settings.data} onSettingsSaved={settings.reload} />;
  if (settings.error) return <LoadError error={settings.error} onRetry={settings.reload} />;
  return <Loading />;
}

/** The bot button opens the app straight on a recipe: `…/doeshka/?recipe=5`. */
function initialScreen(): Screen {
  const id = Number(new URLSearchParams(location.search).get('recipe'));
  return Number.isInteger(id) && id > 0 ? { name: 'recipe', id } : { name: 'stock' };
}

function Main({ settings, onSettingsSaved }: { settings: Settings; onSettingsSaved: () => Promise<void> }) {
  const [screen, setScreen] = useState<Screen>(initialScreen);
  const scrollTops = useRef<Partial<Record<Screen['name'], number>>>({});
  const [notice, setNotice] = useState<Notice | null>(null);
  const lots = useResource(api.lots);
  const recipes = useResource(api.recipes);

  const notify = useCallback((next: Notice) => setNotice(next), []);
  useEffect(() => {
    if (!notice) return;
    const timer = setTimeout(() => setNotice(null), NOTICE_MS);
    return () => clearTimeout(timer);
  }, [notice]);

  // After returning from a form the list keeps its position, while a form always opens at the top.
  const go = (next: Screen) => {
    scrollTops.current[screen.name] = window.scrollY;
    setScreen(next);
  };
  useLayoutEffect(() => {
    window.scrollTo(0, TABS.includes(screen.name) ? (scrollTops.current[screen.name] ?? 0) : 0);
  }, [screen]);

  const undo = async (action: () => Promise<unknown>) => {
    setNotice(null);
    try {
      await action();
      await Promise.all([lots.reload(), recipes.reload()]);
    } catch (error) {
      notify({ text: errorText(error) });
    }
  };

  const toStock = () => {
    go({ name: 'stock' });
    void lots.reload();
  };
  const toRecipes = () => {
    go({ name: 'recipes' });
    void recipes.reload();
  };
  const toSettings = () => go({ name: 'settings' });

  const isForm = !TABS.includes(screen.name);
  return (
    <>
      <main className={isForm ? 'page' : 'page with-tabs'}>
        {screen.name === 'stock' && (
          <Stock lots={lots} notify={notify} onAdd={() => go({ name: 'lot' })} onEdit={(lot) => go({ name: 'lot', lot })} />
        )}
        {screen.name === 'lot' && <LotForm lot={screen.lot} settings={settings} notify={notify} onClose={toStock} />}
        {screen.name === 'recipes' && (
          <Recipes recipes={recipes} onAdd={() => go({ name: 'recipeForm' })} onOpen={(id) => go({ name: 'recipe', id })} />
        )}
        {screen.name === 'recipe' && (
          <RecipeCard
            id={screen.id}
            recipes={recipes}
            notify={notify}
            onEdit={(recipe) => go({ name: 'recipeForm', recipe })}
            onClose={toRecipes}
          />
        )}
        {screen.name === 'recipeForm' && (
          <RecipeForm
            recipe={screen.recipe}
            notify={notify}
            onSaved={async (id) => {
              await recipes.reload();
              go({ name: 'recipe', id });
            }}
            onDeleted={toRecipes}
            onClose={() => (screen.recipe ? go({ name: 'recipe', id: screen.recipe.id }) : toRecipes())}
          />
        )}
        {screen.name === 'settings' && (
          <SettingsScreen
            settings={settings}
            onEditSettings={() => go({ name: 'settingsForm' })}
            onEditProduct={(product) => go({ name: 'product', product })}
          />
        )}
        {screen.name === 'settingsForm' && (
          <SettingsForm settings={settings} notify={notify} onSaved={onSettingsSaved} onClose={toSettings} />
        )}
        {screen.name === 'product' && <ProductForm product={screen.product} settings={settings} notify={notify} onClose={toSettings} />}
      </main>

      {notice && (
        <div className={isForm ? 'notice' : 'notice above-tabs'} role="status">
          <span>{notice.text}</span>
          {notice.undo && (
            <button type="button" onClick={() => void undo(notice.undo!)}>
              Отменить
            </button>
          )}
        </div>
      )}

      {!isForm && (
        <nav className="tabs">
          <button type="button" aria-current={screen.name === 'stock' ? 'page' : undefined} onClick={toStock}>
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <path d="M7 3h10a1 1 0 0 1 1 1v16a1 1 0 0 1-1 1H7a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1ZM6 10h12M9 6v1.5M9 13v3" />
            </svg>
            Запасы
          </button>
          <button type="button" aria-current={screen.name === 'recipes' ? 'page' : undefined} onClick={toRecipes}>
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <path d="M19 17V4H8a3 3 0 0 0-3 3v10.5M19 17H7.5a2.5 2.5 0 0 0 0 5H19M9 8h6M9 12h4" transform="translate(0 -1.5)" />
            </svg>
            Рецепты
          </button>
          <button type="button" aria-current={screen.name === 'settings' ? 'page' : undefined} onClick={toSettings}>
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <path d="M4 7h9M19 7h1M4 17h1M11 17h9M16 4.5v5M8 14.5v5" />
            </svg>
            Настройки
          </button>
        </nav>
      )}
    </>
  );
}
