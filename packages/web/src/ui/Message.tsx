import { useState } from 'react';
import type { RequestError } from '../api';
import { webApp } from '../telegram';

interface MessageProps {
  title: string;
  text: string;
  action?: { label: string; run: () => void; disabled?: boolean };
}

export function Message({ title, text, action }: MessageProps) {
  return (
    <div className="message">
      <h1>{title}</h1>
      <p>{text}</p>
      {action && (
        <button type="button" className="button" onClick={action.run} disabled={action.disabled}>
          {action.label}
        </button>
      )}
    </div>
  );
}

export function Loading() {
  return (
    <div className="message" aria-busy="true">
      <div className="spinner" role="status" aria-label="Загрузка" />
    </div>
  );
}

/** A full-screen message: loading failed and there is nothing to show. */
export function LoadError({ error, onRetry }: { error: RequestError; onRetry: () => Promise<void> }) {
  const [busy, setBusy] = useState(false);
  const retry = {
    label: 'Повторить',
    disabled: busy,
    run: () => {
      setBusy(true);
      void onRetry().finally(() => setBusy(false));
    },
  };
  switch (error.code) {
    case 'forbidden':
      return <Message title="Нет доступа" text="Это личное приложение. Доступ выдаёт его владелец." />;
    case 'unauthorized':
    case 'expired':
      return (
        <Message
          title="Сеанс устарел"
          text="Закройте приложение и откройте его снова из чата с ботом."
          action={{ label: 'Закрыть', run: () => webApp?.close() }}
        />
      );
    case 'network':
      return <Message title="Нет связи с сервером" text="Проверьте интернет и попробуйте ещё раз." action={retry} />;
    default:
      return <Message title="Что-то сломалось" text="Сервер ответил с ошибкой. Попробуйте ещё раз чуть позже." action={retry} />;
  }
}
