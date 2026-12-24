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

import { ANSWERS, CLUSTER, REFUSED } from './answers';
import { extras } from './extras';
import { badge, flash, installDemo } from './shim';

installDemo(ANSWERS, REFUSED);
// Log out leads to a server's sign-in page: there is none here.
watchLeaving(flash);

// Hash routing: a static host has no fallback for deep links, and the demo lives under a sub-path.
if (!location.hash) location.replace(`#/c/${CLUSTER}`);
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
badge(__KT_SOURCE__);
