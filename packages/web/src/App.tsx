import { useEffect, useState } from 'react';
import { getSettings, RequestError } from './api';
import { webApp } from './telegram';

type State = 'loading' | 'ready' | RequestError['code'];

export function App() {
  if (!webApp) {
    return <Message title="Откройте в Telegram" text="Доешка работает внутри Telegram: нажмите кнопку в чате с ботом." />;
  }
  return <Session onClose={() => webApp?.close()} />;
}

function Session({ onClose }: { onClose: () => void }) {
  const [state, setState] = useState<State>('loading');
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let current = true;
    getSettings().then(
      () => current && setState('ready'),
      (error: unknown) => current && setState(error instanceof RequestError ? error.code : 'internal'),
    );
    return () => {
      current = false;
    };
  }, [attempt]);

  const retry = () => {
    setState('loading');
    setAttempt((value) => value + 1);
  };

  switch (state) {
    case 'loading':
      return (
        <main className="screen" aria-busy="true">
          <div className="spinner" role="status" aria-label="Загрузка" />
        </main>
      );
    case 'ready':
      return <Message title="Запасов пока нет" text="Скоро здесь появятся продукты и сроки, до которых их нужно съесть." />;
    case 'forbidden':
      return <Message title="Нет доступа" text="Это личное приложение. Доступ выдаёт его владелец." />;
    case 'unauthorized':
    case 'expired':
      return (
        <Message
          title="Сеанс устарел"
          text="Закройте приложение и откройте его снова из чата с ботом."
          action={{ label: 'Закрыть', run: onClose }}
        />
      );
    case 'network':
      return (
        <Message
          title="Нет связи с сервером"
          text="Проверьте интернет и попробуйте ещё раз."
          action={{ label: 'Повторить', run: retry }}
        />
      );
    default:
      return (
        <Message
          title="Что-то сломалось"
          text="Сервер ответил с ошибкой. Попробуйте ещё раз чуть позже."
          action={{ label: 'Повторить', run: retry }}
        />
      );
  }
}

interface MessageProps {
  title: string;
  text: string;
  action?: { label: string; run: () => void };
}

function Message({ title, text, action }: MessageProps) {
  return (
    <main className="screen">
      <h1>{title}</h1>
      <p>{text}</p>
      {action && (
        <button type="button" onClick={action.run}>
          {action.label}
        </button>
      )}
    </main>
  );
}
