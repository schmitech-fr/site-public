import { fileURLToPath } from 'node:url';
import { defineConfig, mergeConfig } from 'vite';
import base from '../vite.config.ts';

// The console's own build, pointed at demo/index.html, with relative asset paths.
export default defineConfig((env) =>
  mergeConfig((base as (e: typeof env) => object)(env), {
    root: fileURLToPath(new URL('.', import.meta.url)),
    base: './',
    define: { __KT_SOURCE__: JSON.stringify(process.env.KT_SOURCE ?? ''), __KT_CONSOLE__: JSON.stringify(process.env.KT_CONSOLE ?? '') },
    build: { outDir: process.env.KT_DEMO_OUT, emptyOutDir: true, sourcemap: false },
    publicDir: false,
  }),
);
