import { CATEGORY_LABELS, formatDays, normalizeName, type Product, type Settings } from '@doeshka/core';
import { useState } from 'react';
import { api } from '../api';
import { LoadError, Loading } from '../ui/Message';
import { useResource } from '../useResource';

interface SettingsScreenProps {
  settings: Settings;
  onEditSettings: () => void;
  onEditProduct: (product?: Product) => void;
}

export function SettingsScreen({ settings, onEditSettings, onEditProduct }: SettingsScreenProps) {
  const products = useResource(api.products);
  const [query, setQuery] = useState('');

  if (!products.data) {
    return products.error ? <LoadError error={products.error} onRetry={products.reload} /> : <Loading />;
  }
  const { items } = products.data;
  const found = items.filter((product) => normalizeName(product.name).includes(normalizeName(query)));

  return (
    <>
      <h1>Настройки</h1>
      <section className="group">
        <ul className="list">
          <li>
            <button type="button" className="row" onClick={onEditSettings}>
              <span className="row-title">Напоминания и сроки</span>
              <span className="row-details">
                Сводка в {settings.digestTime} · запас {settings.bufferPercent}% срока
              </span>
            </button>
          </li>
        </ul>
      </section>
      <section className="group">
        <h2>Продукты</h2>
        {items.length > 0 && (
          <input
            type="search"
            className="search"
            aria-label="Поиск продукта"
            placeholder="Поиск"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
          />
        )}
        {found.length > 0 ? (
          <ul className="list">
            {found.map((product) => (
              <li key={product.id}>
                <button type="button" className="row" onClick={() => onEditProduct(product)}>
                  <span className="row-title">{product.name}</span>
                  <span className="row-details">{describe(product)}</span>
                </button>
              </li>
            ))}
          </ul>
        ) : (
          <p className="group-note">
            {items.length === 0 ? 'Продукты появятся здесь после первой покупки.' : 'Ничего не нашлось.'}
          </p>
        )}
      </section>
      <div className="bottom-action">
        <button type="button" className="button" onClick={() => onEditProduct()}>
          Новый продукт
        </button>
      </div>
    </>
  );
}

function describe(product: Product): string {
  const parts = [CATEGORY_LABELS[product.category]];
  if (product.isStaple) parts.push('всегда есть');
  if (product.defaultShelfDays !== null) parts.push(`хранится ${formatDays(product.defaultShelfDays)}`);
  if (product.afterOpenDays !== null) parts.push(`вскрытый — ${formatDays(product.afterOpenDays)}`);
  return parts.join(' · ');
}
