import { useEffect, useEffectEvent } from 'react';

/** The part of https://core.telegram.org/bots/webapps that the app uses */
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

/** The Telegram script also loads in a regular browser, but initData is empty there. */
export const webApp = window.Telegram?.WebApp.initData ? window.Telegram.WebApp : null;

/** Passes the Telegram theme to the styles and follows its changes. The Telegram script updates the theme colors itself. */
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
 * Shows the "Back" button in the Telegram header while the component is on screen.
 * The most recently mounted component gets the press: an open menu closes before the form below it.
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

/** While there are unsaved changes, Telegram asks for confirmation before closing the app. */
export function useClosingConfirmation(isNeeded: boolean): void {
  useEffect(() => {
    if (!isNeeded) return;
    webApp?.enableClosingConfirmation();
    return () => webApp?.disableClosingConfirmation();
  }, [isNeeded]);
}
