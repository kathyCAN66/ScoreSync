import { createRoot } from 'react-dom/client';
import { setBaseUrl } from '@workspace/api-client-react';

import App from './App';

import './index.css';

const apiOrigin = (import.meta.env.VITE_API_ORIGIN as string | undefined)?.trim();

if (apiOrigin) {
  try {
    setBaseUrl(new URL(apiOrigin).origin);
  } catch {
    throw new Error('VITE_API_ORIGIN must be a valid absolute API URL.');
  }
}

createRoot(document.getElementById('root')!).render(<App />);
