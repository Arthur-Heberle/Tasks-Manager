import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { installApi } from './api.js';
import { App } from './app/App.js';
// Roadmap fonts, bundled so the app needs no network.
import '@fontsource/inter/400.css';
import '@fontsource/inter/500.css';
import '@fontsource/inter/600.css';
import '@fontsource/space-grotesk/500.css';
import '@fontsource/space-grotesk/600.css';
import '@fontsource/space-grotesk/700.css';
// The Board: canvas styles and the chalk handwriting.
import '@fontsource/caveat/600.css';
import '@xyflow/react/style.css';
import './styles.css';

const api = installApi();

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App api={api} />
  </StrictMode>,
);
