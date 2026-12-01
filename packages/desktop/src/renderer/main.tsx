import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { installApi } from './api.js';
import { App } from './app/App.js';

installApi();

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
