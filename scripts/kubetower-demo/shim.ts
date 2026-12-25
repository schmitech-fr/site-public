// Read-only demo: every read is answered inside the page, everything else is refused.
// Installed before the console mounts. No request ever leaves the page; the document's policy says so too.
import type { LogLine } from './console';

type Answer = (path: string, params: URLSearchParams, body: unknown) => unknown;
type Logs = (params: URLSearchParams) => { first: LogLine[]; next?: (tick: number) => LogLine } | undefined;

const problem = (status: number, code: string, message: string): Response =>
  new Response(JSON.stringify({ code, message, state: 'refused', reason: { code, message } }), { status, headers: { 'Content-Type': 'application/problem+json' } });

/** The reads nobody wrote an answer for. The checks fail when it is not empty. */
export const missing = new Set<string>();
/** The extras' reads that are POSTs, since a real one dials or carries a question. Named one by one: any other is refused. */
const ASKING = /^\/x\/[^/]+\/(redis\/instances\/[^/]+\/[^/]+\/\d+(\/(probe|key))?|cnpg\/clusters\/[^/]+\/[^/]+\/(lag|stats|tables(\/[^/]+\/[^/]+)?)|kafka\/clusters\/[^/]+\/[^/]+\/(brokers|topic|messages|groups|group|acls))\/?$/;

export function installDemo(answer: Answer, logs: Logs): void {
  window.fetch = async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
    const url = new URL(typeof input === 'string' ? input : input instanceof URL ? input.href : input.url, window.location.href);
    const method = (init?.method ?? (input instanceof Request ? input.method : 'GET')).toUpperCase();
    const path = decodeURIComponent(url.pathname);
    if (method !== 'GET' && !(method === 'POST' && ASKING.test(path))) { flash(); return problem(403, 'read_only', 'Demo · read-only'); }
    const body = answer(path, url.searchParams, typeof init?.body === 'string' ? JSON.parse(init.body) : undefined);
    if (body === undefined) { missing.add(`${method} ${path}${url.search}`); return problem(404, 'absent', 'Not in the demo'); }
    const refused = body as { problem?: number; code: string; message: string };
    if (typeof refused.problem === 'number') return problem(refused.problem, refused.code, refused.message);
    return new Response(JSON.stringify(body), { status: 200, headers: { 'Content-Type': 'application/json' } });
  };

  // Terminals are WebSockets: none opens.
  class Closed extends EventTarget {
    readonly readyState = 3;
    onopen = null; onmessage = null; onclose = null; onerror = null;
    constructor() { super(); flash(); queueMicrotask(() => { this.dispatchEvent(new Event('error')); this.dispatchEvent(new Event('close')); }); }
    send(): void {} close(): void {}
  }
  // A log is an EventSource: the world writes it.
  class LogSource extends EventTarget {
    readyState = 0;
    onopen: ((event: Event) => void) | null = null; onmessage: ((event: MessageEvent<string>) => void) | null = null; onerror: ((event: Event) => void) | null = null;
    private timer: ReturnType<typeof setInterval> | undefined;
    constructor(address: string | URL) {
      super();
      const url = new URL(address, window.location.href);
      const found = url.pathname === '/api/logs' ? logs(url.searchParams) : undefined;
      setTimeout(() => {
        if (this.readyState === 2) return;
        if (found === undefined) { missing.add(`EventSource ${url.pathname}${url.search}`); this.readyState = 2; this.onerror?.(new Event('error')); return; }
        this.readyState = 1;
        this.onopen?.(new Event('open'));
        const stamps = url.searchParams.get('timestamps') === 'true';
        const say = (one: LogLine) => this.tell({ type: 'line', at: one.at, container: one.container, text: stamps ? `${one.at} ${one.text}` : one.text });
        found.first.forEach(say);
        const { next } = found;
        if (next === undefined || url.searchParams.get('follow') === 'false') { this.tell({ type: 'end' }); return; }
        let tick = 0;
        this.timer = setInterval(() => { say(next(tick)); tick++; }, 1400);
      }, 60);
    }
    private tell(event: unknown): void { if (this.readyState === 1) this.onmessage?.(new MessageEvent('message', { data: JSON.stringify(event) })); }
    close(): void { this.readyState = 2; clearInterval(this.timer); }
  }
  Object.assign(window, { WebSocket: Closed, EventSource: LogSource });
  Object.defineProperty(navigator, 'serviceWorker', { value: undefined, configurable: true });
  (window as unknown as { __ktDemoMissing: Set<string> }).__ktDemoMissing = missing;
}

export function flash(): void {
  document.getElementById('kt-demo-badge')?.animate([{ transform: 'scale(1)' }, { transform: 'scale(1.15)' }, { transform: 'scale(1)' }], { duration: 220 });
}
