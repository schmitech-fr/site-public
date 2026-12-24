import './demo.css';

import { QueryClientProvider } from '@tanstack/react-query';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { createHashRouter, RouterProvider } from 'react-router';

import { watchLeaving } from '../ui/src/auth/leave';
import { KeyboardStack } from '../ui/src/keyboard/KeyboardStack';
import { createQueryClient } from '../ui/src/query/client';
import { buildRoutes } from '../ui/src/router/routes';
import { ShellProvider } from '../ui/src/shell/ShellContext';

import { answer, CLUSTER } from './answers';
import { logs } from './console';
import { extras } from './extras';
import { flash, installDemo } from './shim';

installDemo(answer, logs);
// Log out leads to a server's sign-in page: there is none here.
watchLeaving(flash);

// Hash routing: a static host has no fallback for deep links, and the demo lives under a sub-path.
// Nobody signs in here: the sign-in page's address opens the cluster too.
const enter = () => { if (!location.hash || /^#\/login\b/.test(location.hash)) location.replace(`#/c/${CLUSTER}`); };
enter();
window.addEventListener('hashchange', enter);
const router = createHashRouter(buildRoutes(extras));
const root = document.getElementById('root');
if (root === null) throw new Error('#root is missing');

createRoot(root).render(
  <StrictMode>
    <QueryClientProvider client={createQueryClient()}>
      <KeyboardStack>
        <ShellProvider extensions={extras}>
          <RouterProvider router={router} />
        </ShellProvider>
      </KeyboardStack>
    </QueryClientProvider>
  </StrictMode>,
);
