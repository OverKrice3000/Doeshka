import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App';
import './styles.css';
import { followTheme, webApp } from './telegram';

followTheme();
webApp?.ready();
webApp?.expand();

const root = document.getElementById('root');
if (!root) throw new Error('Нет элемента #root');
createRoot(root).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
