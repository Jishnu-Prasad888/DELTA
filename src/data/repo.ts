// Where projects and tutor conversations are stored. Signed out, they live in
// this browser; signed in, they live in the account on the DELTA server.

export type Collection = 'projects' | 'conversations';

export interface DocMeta {
  id: string;
  name: string;
  updatedAt: number;
}

export interface Doc<T> extends DocMeta {
  data: T;
}

export interface Repo {
  list(collection: Collection): Promise<DocMeta[]>;
  get<T>(collection: Collection, id: string): Promise<Doc<T> | null>;
  put<T>(collection: Collection, id: string, name: string, data: T): Promise<DocMeta>;
  remove(collection: Collection, id: string): Promise<void>;
}

export const newId = (): string =>
  `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;

// ─── Browser storage ─────────────────────────────────────────────────────────

const indexKey = (c: Collection) => `delta:${c}`;
const docKey = (c: Collection, id: string) => `delta:${c}:${id}`;

function readIndex(c: Collection): DocMeta[] {
  try {
    return JSON.parse(localStorage.getItem(indexKey(c)) ?? '[]');
  } catch {
    return [];
  }
}

function writeIndex(c: Collection, docs: DocMeta[]) {
  localStorage.setItem(indexKey(c), JSON.stringify(docs));
}

export const localRepo: Repo = {
  async list(c) {
    return readIndex(c).sort((a, b) => b.updatedAt - a.updatedAt);
  },
  async get<T>(c: Collection, id: string) {
    const meta = readIndex(c).find((d) => d.id === id);
    const raw = localStorage.getItem(docKey(c, id));
    return meta && raw ? { ...meta, data: JSON.parse(raw) as T } : null;
  },
  async put(c, id, name, data) {
    const meta = { id, name, updatedAt: Date.now() };
    localStorage.setItem(docKey(c, id), JSON.stringify(data));
    writeIndex(c, [meta, ...readIndex(c).filter((d) => d.id !== id)]);
    return meta;
  },
  async remove(c, id) {
    localStorage.removeItem(docKey(c, id));
    writeIndex(c, readIndex(c).filter((d) => d.id !== id));
  },
};

// ─── Account server ──────────────────────────────────────────────────────────

export class ApiError extends Error {
  readonly status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

export async function api<T>(path: string, method = 'GET', body?: unknown): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`/api${path}`, {
      method,
      headers: body === undefined ? undefined : { 'Content-Type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch {
    throw new ApiError(0, "Can't reach the DELTA server.");
  }
  const json = await res.json().catch(() => null);
  if (!res.ok || json === null) {
    throw new ApiError(res.status, json?.error ?? "Can't reach the DELTA server.");
  }
  return json as T;
}

export const remoteRepo: Repo = {
  list: (c) => api(`/${c}`),
  async get(c, id) {
    try {
      return await api(`/${c}/${id}`);
    } catch (err) {
      if (err instanceof ApiError && err.status === 404) return null;
      throw err;
    }
  },
  put: (c, id, name, data) => api(`/${c}/${id}`, 'PUT', { name, data }),
  remove: async (c, id) => {
    await api(`/${c}/${id}`, 'DELETE');
  },
};

let active: Repo = localRepo;
export const repo = () => active;
export const setRepo = (next: Repo) => {
  active = next;
};
