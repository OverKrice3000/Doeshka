import { useEffect, useEffectEvent } from 'react';

/** Используемая часть https://core.telegram.org/bots/webapps */
interface TelegramWebApp {
  initData: string;
  colorScheme: 'light' | 'dark';
  ready(): void;
  expand(): void;
  close(): void;
  openLink(url: string): void;
  enableClosingConfirmation(): void;
  disableClosingConfirmation(): void;
  onEvent(event: 'themeChanged', callback: () => void): void;
  BackButton: {
    show(): void;
    hide(): void;
    onClick(callback: () => void): void;
  };
}

declare global {
  interface Window {
    Telegram?: { WebApp: TelegramWebApp };
  }
}

/** Скрипт Telegram загружается и в обычном браузере, но initData там пустая. */
export const webApp = window.Telegram?.WebApp.initData ? window.Telegram.WebApp : null;

/** Передаёт тему Telegram в стили и следит за её сменой. Цвета темы скрипт Telegram обновляет сам. */
export function followTheme(): void {
  if (!webApp) return;
  const apply = () => {
    document.documentElement.dataset.theme = webApp.colorScheme;
  };
  apply();
  webApp.onEvent('themeChanged', apply);
}

const backHandlers: (() => void)[] = [];
webApp?.BackButton.onClick(() => backHandlers.at(-1)?.());

/**
 * Показывает кнопку «Назад» в шапке Telegram, пока компонент на экране.
 * Нажатие получает последний появившийся: открытое меню закрывается раньше формы под ним.
 */
export function useBackButton(onBack: () => void): void {
  const handle = useEffectEvent(onBack);
  useEffect(() => {
    const handler = () => handle();
    backHandlers.push(handler);
    webApp?.BackButton.show();
    return () => {
      backHandlers.splice(backHandlers.indexOf(handler), 1);
      if (backHandlers.length === 0) webApp?.BackButton.hide();
    };
  }, []);
}

/** Пока есть несохранённое, Telegram переспрашивает перед закрытием приложения. */
export function useClosingConfirmation(isNeeded: boolean): void {
  useEffect(() => {
    if (!isNeeded) return;
    webApp?.enableClosingConfirmation();
    return () => webApp?.disableClosingConfirmation();
  }, [isNeeded]);
}
