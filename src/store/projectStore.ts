// The list of saved circuits, which one is open, and autosave.

import { create } from 'zustand';
import { useStore } from './index';
import { useSimStore } from './simStore';
import { repo, newId, type DocMeta } from '../data/repo';
import { serializeGraph, deserializeGraph } from '../model/serialization';
import {
  emptyGraph,
  getCustomComponentDefs,
  registerCustomComponent,
  type CircuitGraph,
  type ComponentDef,
} from '../model/types';

export interface ProjectData {
  graph: unknown;
  /** User-defined components this circuit may use. */
  custom: ComponentDef[];
}

export type SaveState = 'saved' | 'saving' | 'error';

interface ProjectStore {
  projects: DocMeta[];
  currentId: string | null;
  name: string;
  saveState: SaveState;
  error: string | null;
  init(): Promise<void>;
  open(id: string): Promise<void>;
  create(name: string, graph?: CircuitGraph): Promise<void>;
  rename(name: string): Promise<void>;
  remove(id: string): Promise<void>;
  /** Schedule an autosave of the open circuit. */
  touch(): void;
  flush(): Promise<void>;
  close(): void;
}

export const CURRENT_PROJECT_KEY = 'delta:current-project';
const SAVE_DELAY = 800;

const customDefs = () => Object.values(getCustomComponentDefs()).filter((d) => !d.library);

export const toProjectData = (graph: CircuitGraph): ProjectData => ({
  graph: JSON.parse(serializeGraph(graph)),
  custom: customDefs(),
});

let timer: ReturnType<typeof setTimeout> | null = null;
/** Captured at edit time, so a pending save can't land on a different project. */
let pending: { id: string; name: string; graph: CircuitGraph } | null = null;
let loading = false;

const errorText = (err: unknown) => (err instanceof Error ? err.message : String(err));

export const useProjectStore = create<ProjectStore>()((set, get) => {
  const show = (id: string, name: string, graph: CircuitGraph) => {
    loading = true;
    useSimStore.getState().reset();
    useStore.getState().openGraph(graph);
    loading = false;
    localStorage.setItem(CURRENT_PROJECT_KEY, id);
    set({ currentId: id, name, saveState: 'saved', error: null });
  };

  const refresh = async () => set({ projects: await repo().list('projects') });

  return {
    projects: [],
    currentId: null,
    name: 'Untitled circuit',
    saveState: 'saved',
    error: null,

    async init() {
      try {
        const projects = await repo().list('projects');
        set({ projects });
        const wanted = localStorage.getItem(CURRENT_PROJECT_KEY);
        const target = projects.find((p) => p.id === wanted) ?? projects[0];
        if (target) return await get().open(target.id);
        // Nothing saved yet: keep whatever is already on the canvas.
        await get().create('My first circuit', useStore.getState().graph);
      } catch (err) {
        set({ saveState: 'error', error: errorText(err) });
      }
    },

    async open(id) {
      await get().flush();
      try {
        const doc = await repo().get<ProjectData>('projects', id);
        if (!doc) throw new Error('That project no longer exists.');
        doc.data.custom?.forEach(registerCustomComponent);
        show(id, doc.name, deserializeGraph(JSON.stringify(doc.data.graph)));
      } catch (err) {
        set({ error: `Couldn't open the project: ${errorText(err)}` });
      }
    },

    async create(name, graph = emptyGraph()) {
      await get().flush();
      const id = newId();
      try {
        await repo().put('projects', id, name, toProjectData(graph));
        await refresh();
        show(id, name, graph);
      } catch (err) {
        set({ saveState: 'error', error: errorText(err) });
      }
    },

    async rename(name) {
      const next = name.trim();
      const { currentId } = get();
      if (!next || !currentId) return;
      set({ name: next });
      get().touch();
      await get().flush();
    },

    async remove(id) {
      if (pending?.id === id) pending = null;
      try {
        await repo().remove('projects', id);
        await refresh();
      } catch (err) {
        return set({ error: errorText(err) });
      }
      if (get().currentId === id) {
        set({ currentId: null });
        const next = get().projects[0];
        if (next) await get().open(next.id);
        else await get().create('Untitled circuit');
      }
    },

    touch() {
      const { currentId, name } = get();
      if (!currentId || loading) return;
      pending = { id: currentId, name, graph: useStore.getState().graph };
      set({ saveState: 'saving' });
      if (timer) clearTimeout(timer);
      timer = setTimeout(() => void get().flush(), SAVE_DELAY);
    },

    async flush() {
      if (timer) clearTimeout(timer);
      timer = null;
      const job = pending;
      if (!job) return;
      pending = null;
      try {
        await repo().put('projects', job.id, job.name, toProjectData(job.graph));
        await refresh();
        if (!pending) set({ saveState: 'saved', error: null });
      } catch (err) {
        pending ??= job; // retried on the next edit
        set({ saveState: 'error', error: `Not saved: ${errorText(err)}` });
      }
    },

    close() {
      if (timer) clearTimeout(timer);
      timer = null;
      pending = null;
      localStorage.removeItem(CURRENT_PROJECT_KEY);
      set({ projects: [], currentId: null, name: 'Untitled circuit', error: null });
      loading = true;
      useSimStore.getState().reset();
      useStore.getState().openGraph(emptyGraph());
      loading = false;
    },
  };
});

useStore.subscribe((state, prev) => {
  // Wait for a drag to finish rather than saving every intermediate position.
  if (state.graph !== prev.graph && !state.interaction.dragComponentId) useProjectStore.getState().touch();
  else if (prev.interaction.dragComponentId && !state.interaction.dragComponentId) useProjectStore.getState().touch();
});
