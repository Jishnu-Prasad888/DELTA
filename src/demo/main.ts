// The demo page: the whole app, sealed off from the visitor's saved work and
// from any server. This has to run before the app loads, so the app is imported
// afterwards.

const memory = new Map<string, string>();
const storage: Storage = {
  get length() { return memory.size; },
  key: (i) => [...memory.keys()][i] ?? null,
  getItem: (k) => memory.get(k) ?? null,
  setItem: (k, v) => void memory.set(k, String(v)),
  removeItem: (k) => void memory.delete(k),
  clear: () => memory.clear(),
};
Object.defineProperty(window, 'localStorage', { configurable: true, value: storage });

const realFetch = window.fetch.bind(window);
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

/** Resolves after a pause, so that "Thinking…" is seen. Stop still works. */
const pause = (ms: number, signal?: AbortSignal | null) => new Promise<void>((resolve, reject) => {
  const timer = setTimeout(resolve, ms);
  signal?.addEventListener('abort', () => { clearTimeout(timer); reject(new DOMException('Aborted', 'AbortError')); });
});

window.fetch = async (input, init) => {
  const url = new URL(input instanceof Request ? input.url : input, location.href);
  if (url.origin === location.origin) {
    return url.pathname.startsWith('/api/') ? json({ error: 'The demo has no accounts.' }, 404) : realFetch(input, init);
  }
  if (url.pathname === '/providers') return json({ default: 'demo', providers: [{ id: 'demo', name: 'Demo tutor', available: true }] });
  if (url.pathname === '/prompt') {
    await pause(900, init?.signal);
    const prompt: string = JSON.parse(String(init?.body)).prompt;
    const question = prompt.split('=== The learner now says ===\n').pop()!.trim();
    const text = (window as { deltaDemo?: { answer(q: string): string } }).deltaDemo!.answer(question);
    return json({ provider: 'demo', text, durationMs: 900 });
  }
  return realFetch(input, init);
};

void import('./boot');
