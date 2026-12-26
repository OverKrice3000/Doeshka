import {
  EXPIRY_STATES,
  formatDate,
  formatDays,
  PLACE_LABELS,
  UNIT_LABELS,
  type ExpiryState,
  type IsoDate,
  type Lot,
  type LotClose,
  type LotList,
} from '@doeshka/core';
import { useState } from 'react';
import { api, errorText } from '../api';
import type { Notify } from '../types';
import { numberText } from '../ui/Field';
import { LoadError, Loading, Message } from '../ui/Message';
import { Sheet } from '../ui/Sheet';
import type { Resource } from '../useResource';

const GROUP_TITLES: Record<ExpiryState, string> = {
  expired: 'Срок вышел',
  today: 'Съесть сегодня',
  soon: 'Скоро',
  ok: 'В порядке',
};

interface StockProps {
  lots: Resource<LotList>;
  notify: Notify;
  onAdd: () => void;
  onEdit: (lot: Lot) => void;
}

export function Stock({ lots, notify, onAdd, onEdit }: StockProps) {
  const [selected, setSelected] = useState<Lot | null>(null);
  const [busyId, setBusyId] = useState<number | null>(null);

  if (!lots.data) return lots.error ? <LoadError error={lots.error} onRetry={lots.reload} /> : <Loading />;
  const { today, items } = lots.data;

  const run = async (lot: Lot, action: () => Promise<unknown>, text: string, undo: () => Promise<unknown>) => {
    setSelected(null);
    setBusyId(lot.id);
    try {
      await action();
      await lots.reload();
      notify({ text: `${lot.product.name}: ${text}`, undo });
    } catch (error) {
      notify({ text: errorText(error) });
    } finally {
      setBusyId(null);
    }
  };
  const close = (lot: Lot, status: LotClose['status']) =>
    void run(lot, () => api.closeLot(lot.id, status), status === 'eaten' ? 'съедено' : 'выброшено', () => api.restoreLot(lot.id));
  const open = (lot: Lot) =>
    void run(lot, () => api.openLot(lot.id), 'вскрыто', () => api.updateLot(lot.id, { openedOn: null }));

  if (items.length === 0) {
    return (
      <Message
        title="Запасов пока нет"
        text="Добавьте первую покупку, и здесь появится срок, до которого её нужно съесть."
        action={{ label: 'Добавить покупку', run: onAdd }}
      />
    );
  }

  return (
    <>
      <h1>Запасы</h1>
      {lots.error && (
        <div className="banner" role="alert">
          <span>Не удалось обновить список.</span>
          <button type="button" onClick={() => void lots.reload()}>
            Повторить
          </button>
        </div>
      )}
      {EXPIRY_STATES.map((state) => {
        const group = items.filter((lot) => lot.state === state);
        if (group.length === 0) return null;
        return (
          <section key={state} className={`group ${state}`}>
            <h2>
              {GROUP_TITLES[state]} <span>{group.length}</span>
            </h2>
            <ul className="list">
              {group.map((lot) => (
                <li key={lot.id} aria-busy={busyId === lot.id}>
                  <button type="button" className="row" onClick={() => setSelected(lot)}>
                    <LotSummary lot={lot} today={today} />
                  </button>
                  {state !== 'expired' && (
                    <button
                      type="button"
                      className="check"
                      aria-label={`Съел: ${lot.product.name}`}
                      disabled={busyId !== null}
                      onClick={() => close(lot, 'eaten')}
                    >
                      <svg viewBox="0 0 24 24" aria-hidden="true">
                        <path d="m5 12.5 4.5 4.5L19 7.5" />
                      </svg>
                    </button>
                  )}
                </li>
              ))}
            </ul>
            {state === 'expired' && <p className="group-note">Есть это уже не стоит. Нажмите на продукт, чтобы выбросить.</p>}
          </section>
        );
      })}
      <div className="bottom-action">
        <button type="button" className="button" onClick={onAdd}>
          Добавить покупку
        </button>
      </div>

      {selected && (
        <Sheet title={selected.product.name} onClose={() => setSelected(null)}>
          {selected.state === 'expired' ? (
            <>
              <button type="button" className="sheet-action danger" onClick={() => close(selected, 'discarded')}>
                Выбросил
              </button>
              <button type="button" className="sheet-action" onClick={() => close(selected, 'eaten')}>
                Уже съел
              </button>
            </>
          ) : (
            <>
              <button type="button" className="sheet-action" onClick={() => close(selected, 'eaten')}>
                Съел
              </button>
              {selected.openedOn === null && (
                <button type="button" className="sheet-action" onClick={() => open(selected)}>
                  Вскрыл
                </button>
              )}
              <button type="button" className="sheet-action danger" onClick={() => close(selected, 'discarded')}>
                Выбросил
              </button>
            </>
          )}
          <button type="button" className="sheet-action" onClick={() => onEdit(selected)}>
            Изменить
          </button>
        </Sheet>
      )}
    </>
  );
}

function LotSummary({ lot, today }: { lot: Lot; today: IsoDate }) {
  const amount = `${numberText(lot.quantity)} ${UNIT_LABELS[lot.unit]}`;
  const details = [
    lot.state !== 'expired' && `срок ${formatDate(lot.hardExpiry, today)}`,
    PLACE_LABELS[lot.place],
    amount,
    lot.openedOn && `вскрыто ${formatDate(lot.openedOn, today)}`,
  ];
  return (
    <>
      <span className="row-title">
        {lot.product.name}
        {lot.note && <span className="row-note"> {lot.note}</span>}
      </span>
      <span className="row-date">{deadline(lot, today)}</span>
      <span className="row-details">{details.filter(Boolean).join(' · ')}</span>
    </>
  );
}

function deadline(lot: Lot, today: IsoDate): string {
  switch (lot.state) {
    case 'expired':
      return `срок вышел ${formatDate(lot.hardExpiry, today)}`;
    case 'today':
      return 'съесть сегодня';
    case 'soon':
      return `съесть до ${formatDate(lot.useBy, today)}, ${formatDays(lot.daysLeft)}`;
    case 'ok':
      return `съесть до ${formatDate(lot.useBy, today)}`;
  }
}
