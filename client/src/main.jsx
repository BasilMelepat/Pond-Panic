import React from 'react';
import { createRoot } from 'react-dom/client';
import App from './App.jsx';
import '@fontsource/agrave-pro/latin-700.css';
import '@fontsource/redaction-35/latin-400.css';
import '@fontsource/redaction-35/latin-400-italic.css';
import '@fontsource/redaction-35/latin-700.css';
import './styles.css';

// The canvas draws text with these faces, so make sure they are fetched before first use.
['700 16px "Agrave Pro"', '700 24px "Redaction 35"'].forEach((f) => document.fonts?.load(f).catch(() => {}));

createRoot(document.getElementById('root')).render(<App />);

if ('serviceWorker' in navigator && import.meta.env.PROD) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js').catch(() => {});
  });
}
