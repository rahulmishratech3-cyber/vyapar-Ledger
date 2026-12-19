import { createRoot } from 'react-dom/client';
import App from './App.tsx';
import './index.css';

// Clean up any legacy PWA service workers and caches so browsers always run the live web app
if (typeof navigator !== 'undefined' && 'serviceWorker' in navigator) {
  navigator.serviceWorker
    .getRegistrations()
    .then((registrations) => {
      for (const registration of registrations) {
        void registration.unregister();
      }
    })
    .catch(() => {
      // Ignore unregister errors in restricted contexts
    });
}

if (typeof window !== 'undefined' && 'caches' in window) {
  caches
    .keys()
    .then((names) => {
      for (const name of names) {
        if (name.includes('workbox') || name.includes('google-fonts') || name.includes('gstatic-fonts')) {
          void caches.delete(name);
        }
      }
    })
    .catch(() => {
      // Ignore cache cleanup errors
    });
}

createRoot(document.getElementById('root')!).render(<App />);
