// Read-only demo: every /api GET is answered from a fixed table, everything else is refused.
// Installed before the console mounts. No request ever leaves the page.

type Answers = Readonly<Record<string, unknown>>;

const problem = (status: number, code: string, message: string): Response =>
  new Response(JSON.stringify({ state: 'refused', reason: { code, message } }), {
    status,
    headers: { 'Content-Type': 'application/problem+json' },
  });

export const missing = new Set<string>();

export function installDemo(answers: Answers, refused: readonly RegExp[]): void {
  const real = window.fetch.bind(window);
  window.fetch = (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
    const href = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
    const url = new URL(href, window.location.href);
    const method = (init?.method ?? (input instanceof Request ? input.method : 'GET')).toUpperCase();
    const api = url.pathname.startsWith('/api/') || url.pathname.startsWith('/auth/');
    if (!api) return url.origin === window.location.origin ? real(input, init) : Promise.resolve(problem(403, 'forbidden', 'demo'));
    if (method !== 'GET') { flash(); return Promise.resolve(problem(403, 'forbidden', 'Read-only demo')); }
    const path = decodeURIComponent(url.pathname);
    if (refused.some((r) => r.test(path))) return Promise.resolve(problem(403, 'forbidden', 'Not in the demo'));
    const body = answers[path];
    if (body === undefined) {
      missing.add(path);
      return Promise.resolve(problem(404, 'absent', 'Not in the demo'));
    }
    return Promise.resolve(new Response(JSON.stringify(body), { status: 200, headers: { 'Content-Type': 'application/json' } }));
  };

  // Terminals, exec, debug and node shells are WebSockets; log streams are EventSources. Neither connects.
  class Closed extends EventTarget {
    readonly readyState = 3;
    onopen = null; onmessage = null; onclose = null; onerror = null;
    constructor() { super(); flash(); queueMicrotask(() => { this.dispatchEvent(new Event('error')); this.dispatchEvent(new Event('close')); }); }
    send(): void {} close(): void {}
  }
  Object.assign(window, { WebSocket: Closed, EventSource: Closed });
  Object.defineProperty(navigator, 'serviceWorker', { value: undefined, configurable: true });
  (window as unknown as { __ktDemoMissing: Set<string> }).__ktDemoMissing = missing;
}

function flash(): void {
  const b = document.getElementById('kt-demo-badge');
  if (!b) return;
  b.animate([{ transform: 'scale(1)' }, { transform: 'scale(1.15)' }, { transform: 'scale(1)' }], { duration: 220 });
}

export function badge(source: string): void {
  const b = document.createElement('a');
  b.id = 'kt-demo-badge';
  b.href = source;
  b.target = '_blank';
  b.rel = 'noopener';
  b.title = 'AGPL-3.0 · source';
  b.textContent = 'Demo · read-only';
  b.style.cssText = 'position:fixed;right:14px;bottom:14px;z-index:2147483647;font:600 12px/1 system-ui,sans-serif;padding:8px 12px;border-radius:999px;background:#1a1c22;color:#fff;opacity:.88;text-decoration:none';
  document.body.appendChild(b);
}
