import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { installApi } from './api.js';
import { App } from './app/App.js';
import './styles.css';

const api = installApi();

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App api={api} />
  </StrictMode>,
);
