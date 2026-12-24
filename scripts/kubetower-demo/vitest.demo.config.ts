import base from '../vite.config.ts';

// The console's own build of its sources, on the demo's checks: no browser, none of its set-up.
export default async () => {
  const { test: _test, ...rest } = await (base as (e: object) => { test?: unknown } | Promise<{ test?: unknown }>)({ mode: 'test', command: 'serve' });
  return { ...rest, define: { __KT_SOURCE__: '""', __KT_CONSOLE__: '""' }, test: { include: ['demo/*.test.ts'], environment: 'node' } };
};
