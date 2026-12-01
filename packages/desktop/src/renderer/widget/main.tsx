import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { installApi } from '../api.js';
import '../styles.css';
import './widget.css';
import { WidgetApp } from './WidgetApp.js';

const api = installApi();

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <WidgetApp api={api} />
  </StrictMode>,
);
