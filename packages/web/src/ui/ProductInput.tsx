import { CATEGORY_LABELS, normalizeName, type Product, type ProductSuggest } from '@doeshka/core';
import { useEffect, useRef, useState } from 'react';
import { api } from '../api';
import { Field } from './Field';

const SUGGEST_DELAY_MS = 150;

interface ProductInputProps {
  /** Focus the field as soon as it appears. */
  autoFocus?: boolean;
  name: string;
  product: Product | null;
  error: string | undefined;
  onName: (name: string) => void;
  onPick: (product: Product) => void;
  onUnpick: () => void;
}

/** Product name with suggestions from the catalog. */
export function ProductInput({ autoFocus = false, name, product, error, onName, onPick, onUnpick }: ProductInputProps) {
  const input = useRef<HTMLInputElement>(null);
  const [isOpen, setOpen] = useState(false);
  const [suggest, setSuggest] = useState<ProductSuggest | null>(null);

  useEffect(() => {
    if (autoFocus) input.current?.focus();
  }, [autoFocus]);

  useEffect(() => {
    if (!isOpen || product) return;
    let current = true;
    const timer = setTimeout(() => {
      // The form works without suggestions: the name is saved anyway.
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

  // An exact match is selected automatically, even without pressing the suggestion.
  const finish = () => {
    setOpen(false);
    if (product) return;
    if (!name.trim()) return;
    // The suggestions may not have loaded in time, so ask again.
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
        // preventDefault keeps the focus in the field until the press is handled.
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
