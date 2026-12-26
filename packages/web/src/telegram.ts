/** Используемая часть https://core.telegram.org/bots/webapps */
interface TelegramWebApp {
  initData: string;
  ready(): void;
  expand(): void;
  close(): void;
}

declare global {
  interface Window {
    Telegram?: { WebApp: TelegramWebApp };
  }
}

/** Скрипт Telegram загружается и в обычном браузере, но initData там пустая. */
export const webApp = window.Telegram?.WebApp.initData ? window.Telegram.WebApp : null;
