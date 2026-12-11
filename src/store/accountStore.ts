// Who is signed in, and moving work between browser storage and the account.

import { create } from 'zustand';
import { api, localRepo, newId, remoteRepo, setRepo, type Collection } from '../data/repo';
import { useProjectStore, toProjectData, CURRENT_PROJECT_KEY } from './projectStore';
import { useStore } from './index';
import { useChatStore } from './chatStore';

interface User {
  username: string;
}

interface AccountStore {
  user: User | null;
  /** False when the DELTA server isn't running; saving then stays in the browser. */
  serverAvailable: boolean;
  allowSignup: boolean;
  ready: boolean;
  /** Number of browser-only items that could be copied into the account. */
  localItems: number;
  init(): Promise<void>;
  signIn(mode: 'login' | 'register', username: string, password: string): Promise<void>;
  signOut(): Promise<void>;
  importLocal(): Promise<void>;
  dismissImport(): void;
}

const COLLECTIONS: Collection[] = ['projects', 'conversations'];

async function countLocal() {
  let n = 0;
  for (const c of COLLECTIONS) n += (await localRepo.list(c)).length;
  return n;
}

/**
 * Save the open circuit before switching storage. If that fails (an expired
 * session, the server stopped), keep a copy in this browser instead of losing it.
 */
async function saveOrRescue() {
  await useProjectStore.getState().flush();
  const { saveState, name } = useProjectStore.getState();
  if (saveState === 'saved') return;
  await localRepo.put('projects', newId(), `${name} (recovered)`, toProjectData(useStore.getState().graph));
}

async function loadWorkspace() {
  await useProjectStore.getState().init();
  await useChatStore.getState().init();
}

export const useAccountStore = create<AccountStore>()((set, get) => ({
  user: null,
  serverAvailable: false,
  allowSignup: true,
  ready: false,
  localItems: 0,

  async init() {
    if (get().ready) return;
    try {
      const me = await api<{ user: User | null; allowSignup: boolean }>('/auth/me');
      set({ serverAvailable: true, user: me.user, allowSignup: me.allowSignup });
      if (me.user) setRepo(remoteRepo);
    } catch {
      set({ serverAvailable: false });
    }
    await loadWorkspace();
    set({ ready: true });
  },

  async signIn(mode, username, password) {
    const { user } = await api<{ user: User }>(`/auth/${mode}`, 'POST', { username, password });
    await saveOrRescue();
    useProjectStore.getState().close();
    useChatStore.getState().close();
    setRepo(remoteRepo);
    set({ user, localItems: await countLocal() });
    await loadWorkspace();
  },

  async signOut() {
    await saveOrRescue();
    await api('/auth/logout', 'POST', {});
    useProjectStore.getState().close();
    useChatStore.getState().close();
    setRepo(localRepo);
    set({ user: null, localItems: 0 });
    await loadWorkspace();
  },

  async importLocal() {
    await useProjectStore.getState().flush();
    const { currentId } = useProjectStore.getState();
    const latest = (await localRepo.list('projects'))[0];
    // The blank circuit created for a brand-new account isn't worth keeping
    // next to the real ones.
    if (latest && currentId && useStore.getState().graph.componentOrder.length === 0) {
      await remoteRepo.remove('projects', currentId);
    }
    for (const c of COLLECTIONS) {
      // Oldest first, so the account keeps the same most-recent order.
      for (const meta of (await localRepo.list(c)).reverse()) {
        const doc = await localRepo.get(c, meta.id);
        if (!doc) continue;
        await remoteRepo.put(c, doc.id, doc.name, doc.data);
        await localRepo.remove(c, doc.id);
      }
    }
    set({ localItems: 0 });
    useProjectStore.getState().close();
    useChatStore.getState().close();
    if (latest) localStorage.setItem(CURRENT_PROJECT_KEY, latest.id);
    await loadWorkspace();
  },

  dismissImport: () => set({ localItems: 0 }),
}));
