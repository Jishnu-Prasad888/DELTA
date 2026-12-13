// Tutor conversations: history, sending a question, and cancelling it.

import { create } from 'zustand';
import { repo, newId, type DocMeta } from '../data/repo';
import { sendAiPrompt, fetchAiProviders, type AiProviderInfo } from '../services/aiProxy';
import { extractNetlistJson, validateNetlist } from '../services/circuitPrompt';
import { buildTutorPrompt, type ChatMessage } from '../tutor/prompt';
import type { Focus } from '../tutor/focus';
import { useStore } from './index';
import { useSimStore } from './simStore';

interface ConversationData {
  messages: ChatMessage[];
}

interface ChatStore {
  conversations: DocMeta[];
  /** null = a new chat that hasn't been saved yet */
  currentId: string | null;
  messages: ChatMessage[];
  /** Conversation waiting for a reply, if any. */
  busyId: string | null;
  error: string | null;
  providers: AiProviderInfo[];
  /** null = not checked yet */
  online: boolean | null;
  provider: string;

  init(): Promise<void>;
  checkProxy(): Promise<void>;
  setProvider(id: string): void;
  newChat(): void;
  open(id: string): Promise<void>;
  remove(id: string): Promise<void>;
  send(text: string, about?: Focus): Promise<void>;
  /** Ask again for the reply that failed or was cancelled. */
  retry(): Promise<void>;
  cancel(): void;
  close(): void;
}

const PROVIDER_KEY = 'delta-ai-provider';
let controller: AbortController | null = null;

const errorText = (err: unknown) => (err instanceof Error ? err.message : String(err));
const title = (text: string) => (text.length > 48 ? `${text.slice(0, 47).trimEnd()}…` : text);

function circuitContext() {
  const { graph, selection } = useStore.getState();
  return {
    graph,
    netValues: useSimStore.getState().netValues,
    selectedLabels: [...selection.selectedComponentIds]
      .map((id) => graph.components[id]?.label)
      .filter(Boolean) as string[],
  };
}

export const useChatStore = create<ChatStore>()((set, get) => {
  const save = async (id: string, name: string, messages: ChatMessage[]) => {
    await repo().put<ConversationData>('conversations', id, name, { messages });
    set({ conversations: await repo().list('conversations') });
  };

  /** Get the tutor's reply to the last message of `messages` and save it. */
  async function reply(id: string, name: string, messages: ChatMessage[]) {
    const question = messages[messages.length - 1];
    const history = messages.slice(0, -1);
    controller = new AbortController();
    set({ busyId: id, error: null });
    try {
      const opts = {
        provider: get().provider === 'auto' ? undefined : get().provider,
        signal: controller.signal,
      };
      const prompt = buildTutorPrompt(history, question.content, circuitContext(), question.about);
      let result = await sendAiPrompt(prompt, opts);

      // A circuit that wouldn't load gets one chance to be corrected.
      const code = extractNetlistJson(result.text);
      const problems = code ? validateNetlist(code) : [];
      if (problems.length > 0) {
        result = await sendAiPrompt(
          `${prompt}\n\nYour previous answer was:\n${result.text}\n\nThe circuit in it has these problems:\n${problems
            .map((p) => `- ${p}`)
            .join('\n')}\n\nSend the whole answer again with a corrected circuit.`,
          opts,
        );
      }

      const answer: ChatMessage = {
        id: newId(),
        role: 'assistant',
        content: result.text,
        provider: result.provider,
        createdAt: Date.now(),
      };
      const next = [...messages, answer];
      // The learner may have switched chats while waiting.
      if (get().currentId === id) set({ messages: next });
      await save(id, name, next);
    } catch (err) {
      if ((err as Error)?.name !== 'AbortError') {
        set({ error: errorText(err) });
        void get().checkProxy();
      }
    } finally {
      controller = null;
      set({ busyId: null });
    }
  }

  return {
    conversations: [],
    currentId: null,
    messages: [],
    busyId: null,
    error: null,
    providers: [],
    online: null,
    provider: localStorage.getItem(PROVIDER_KEY) || 'auto',

    async init() {
      try {
        const conversations = await repo().list('conversations');
        set({ conversations });
        if (conversations[0]) await get().open(conversations[0].id);
      } catch (err) {
        set({ error: errorText(err) });
      }
    },

    async checkProxy() {
      try {
        const res = await fetchAiProviders();
        const providers = res.providers.filter((p) => p.available);
        set({ providers, online: providers.length > 0 });
      } catch {
        set({ providers: [], online: false });
      }
    },

    setProvider(id) {
      localStorage.setItem(PROVIDER_KEY, id);
      set({ provider: id });
    },

    newChat: () => set({ currentId: null, messages: [], error: null }),

    async open(id) {
      try {
        const doc = await repo().get<ConversationData>('conversations', id);
        set({ currentId: id, messages: doc?.data.messages ?? [], error: null });
      } catch (err) {
        set({ error: errorText(err) });
      }
    },

    async remove(id) {
      if (get().busyId === id) controller?.abort();
      try {
        await repo().remove('conversations', id);
        set({ conversations: await repo().list('conversations') });
        if (get().currentId === id) get().newChat();
      } catch (err) {
        set({ error: errorText(err) });
      }
    },

    async send(text, about) {
      const content = text.trim();
      if (!content || get().busyId) return;
      const id = get().currentId ?? newId();
      const messages: ChatMessage[] = [
        ...get().messages,
        { id: newId(), role: 'user', content, createdAt: Date.now(), ...(about ? { about } : {}) },
      ];
      const name = get().conversations.find((c) => c.id === id)?.name ?? title(content);
      set({ currentId: id, messages, busyId: id, error: null });
      try {
        await save(id, name, messages);
      } catch (err) {
        set({ error: `Couldn't save this chat: ${errorText(err)}` });
      }
      await reply(id, name, messages);
    },

    async retry() {
      const { currentId, messages, busyId, conversations } = get();
      if (!currentId || busyId || messages[messages.length - 1]?.role !== 'user') return;
      const name = conversations.find((c) => c.id === currentId)?.name ?? title(messages[0].content);
      await reply(currentId, name, messages);
    },

    cancel: () => controller?.abort(),

    close() {
      controller?.abort();
      set({ conversations: [], currentId: null, messages: [], error: null, busyId: null });
    },
  };
});
