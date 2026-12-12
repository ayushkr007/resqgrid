import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './styles/index.css';
import { AppRouter } from './app/router';
import { bootstrap, Providers } from './app/providers';

const root = createRoot(document.getElementById('root')!);

// Never let a startup step block the first render: a service worker that cannot register
// (untrusted certificate, private window) may never settle. Give it 4 s, then render anyway.
const STARTUP_TIMEOUT_MS = 4000;
const timeout = new Promise<void>((_, reject) =>
  setTimeout(() => reject(new Error(`startup took longer than ${STARTUP_TIMEOUT_MS} ms`)), STARTUP_TIMEOUT_MS),
);

Promise.race([bootstrap(), timeout])
  .catch((e: unknown) => console.error('Startup step failed; continuing without it.', e))
  .finally(() => {
    root.render(
      <StrictMode>
        <Providers>
          <AppRouter />
        </Providers>
      </StrictMode>,
    );
  });
