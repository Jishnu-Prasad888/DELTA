import React, { useEffect, useRef, useState } from 'react';
import { ArrowUp, ChevronDown, Square, SquarePen, Trash2 } from 'lucide-react';
import { Menu } from './Menu';
import { useChatStore } from '../../store/chatStore';
import { useStore } from '../../store';
import { useUiStore } from '../../store/uiStore';
import { Markdown } from '../../tutor/Markdown';
import { extractNetlistJson, validateNetlist } from '../../services/circuitPrompt';
import { deserializeNetlist } from '../../model/netlist';
import { preserveComponentLayout } from '../../model/graph';
import { AI_PROXY_URL } from '../../services/aiProxy';

export function TutorPanel() {
  const chat = useChatStore();
  const draft = useUiStore((s) => s.draft);
  const [text, setText] = useState('');
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const endRef = useRef<HTMLDivElement>(null);
  const waiting = chat.busyId !== null && chat.busyId === chat.currentId;

  useEffect(() => {
    void useChatStore.getState().checkProxy();
  }, []);

  useEffect(() => {
    if (!draft) return;
    setText(draft);
    useUiStore.getState().set({ draft: '' });
    inputRef.current?.focus();
  }, [draft]);

  useEffect(() => {
    endRef.current?.scrollIntoView({ block: 'end' });
  }, [chat.messages.length, waiting]);

  const submit = (value = text) => {
    if (!value.trim() || chat.busyId) return;
    setText('');
    void chat.send(value);
  };

  const current = chat.conversations.find((c) => c.id === chat.currentId);
  const last = chat.messages[chat.messages.length - 1];

  return (
    <div className="h-full flex flex-col min-h-0">
      <div className="flex items-center gap-1 px-2 h-10 border-b border-[var(--border)] shrink-0">
        <div className="min-w-0 flex-1">
          <Menu title="Chat history" width={300} label={<><span className="truncate max-w-[240px]">{current?.name ?? 'New chat'}</span><ChevronDown size={14} className="shrink-0" /></>}>
            {(close) => (
              <div className="max-h-72 overflow-y-auto">
                {chat.conversations.length === 0 && <p className="p-2 text-[var(--muted)]">Your past chats will appear here.</p>}
                {chat.conversations.map((c) => (
                  <div key={c.id} className="flex items-center gap-1">
                    <button className={`menu-item min-w-0 ${c.id === chat.currentId ? 'btn-active' : ''}`} onClick={() => { close(); void chat.open(c.id); }}>
                      <span className="truncate flex-1">{c.name}</span>
                      <span className="text-[11px] text-[var(--muted)] shrink-0">{new Date(c.updatedAt).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}</span>
                    </button>
                    <button className="btn btn-icon" title={`Delete chat "${c.name}"`} onClick={() => { if (confirm(`Delete the chat "${c.name}"?`)) void chat.remove(c.id); }}>
                      <Trash2 size={13} />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </Menu>
        </div>
        <button className="btn btn-icon" title="New chat" onClick={() => { chat.newChat(); inputRef.current?.focus(); }}><SquarePen size={15} /></button>
      </div>

      <div className="flex-1 min-h-0 overflow-y-auto px-3 py-3 space-y-4">
        {chat.online === false && <Offline />}
        {chat.messages.length === 0 && <Welcome onAsk={submit} disabled={chat.online === false} />}
        {chat.messages.map((m) =>
          m.role === 'user' ? (
            <div key={m.id} className="ml-8 rounded-lg px-3 py-2 bg-[var(--accent-soft)] whitespace-pre-wrap break-words">{m.content}</div>
          ) : (
            <Reply key={m.id} content={m.content} />
          ),
        )}
        {waiting && <Waiting />}
        {!chat.busyId && last?.role === 'user' && (
          <div className="flex flex-col items-start gap-2" role="alert">
            <p style={{ color: 'var(--danger)' }} className="whitespace-pre-wrap break-words">{chat.error ?? 'No reply yet.'}</p>
            <button className="btn btn-outline" onClick={() => void chat.retry()}>Try again</button>
          </div>
        )}
        {chat.error && last?.role !== 'user' && <p role="alert" style={{ color: 'var(--danger)' }}>{chat.error}</p>}
        <div ref={endRef} />
      </div>

      <div className="p-2 border-t border-[var(--border)] shrink-0">
        <div className="rounded-lg border border-[var(--border)] focus-within:border-[var(--accent)] bg-[var(--panel)]">
          <textarea
            ref={inputRef}
            rows={3}
            aria-label="Message the tutor"
            placeholder="Ask about your circuit, or ask for one to be built"
            className="w-full resize-none bg-transparent px-2.5 pt-2 outline-none"
            value={text}
            onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
                e.preventDefault();
                submit();
              }
            }}
          />
          <div className="flex items-center gap-2 px-1.5 pb-1.5">
            <select aria-label="Which AI answers" className="bg-transparent text-[11px] text-[var(--muted)] outline-none max-w-[170px]" value={chat.provider} onChange={(e) => chat.setProvider(e.target.value)}>
              <option value="auto">AI: automatic</option>
              {chat.providers.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
              {chat.provider !== 'auto' && !chat.providers.some((p) => p.id === chat.provider) && <option value={chat.provider}>{chat.provider} (not found)</option>}
            </select>
            <span className="text-[11px] text-[var(--muted)] ml-auto">Sees your canvas</span>
            {chat.busyId ? (
              <button className="btn btn-outline btn-icon" title="Stop" onClick={chat.cancel}><Square size={13} /></button>
            ) : (
              <button className="btn btn-primary btn-icon" title="Send (Enter)" disabled={!text.trim()} onClick={() => submit()}><ArrowUp size={15} /></button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

function Welcome({ onAsk, disabled }: { onAsk: (q: string) => void; disabled: boolean }) {
  const empty = useStore((s) => s.graph.componentOrder.length === 0);
  const questions = empty
    ? ['Build me a half adder and explain it', 'Where should I start with logic gates?', 'Show me how a circuit can remember a bit']
    : ['Explain what this circuit does', 'Why do the outputs have these values right now?', 'Is there a simpler way to build this?'];
  return (
    <div className="space-y-3">
      <p className="leading-relaxed text-[var(--muted)]">Ask anything about the circuit on the canvas. The tutor sees its wiring and the current signal values.</p>
      <div className="flex flex-col items-start gap-1.5">
        {questions.map((q) => (
          <button key={q} className="btn btn-outline !h-auto py-1.5 !whitespace-normal text-left" disabled={disabled} onClick={() => onAsk(q)}>{q}</button>
        ))}
      </div>
    </div>
  );
}

function Offline() {
  return (
    <div className="rounded-lg border border-[var(--border)] bg-[var(--panel-soft)] p-3 space-y-2">
      <p className="font-semibold">The tutor is offline</p>
      <p className="text-[var(--muted)] leading-relaxed">
        Nothing is answering at <code className="font-mono">{AI_PROXY_URL}</code>. Run <code className="font-mono">npm run ai-proxy</code> with Claude Code, Codex, Cursor, Antigravity or Kiro installed. The simulator works without it.
      </p>
      <button className="btn btn-outline" onClick={() => void useChatStore.getState().checkProxy()}>Check again</button>
    </div>
  );
}

function Waiting() {
  const [seconds, setSeconds] = useState(0);
  useEffect(() => {
    const id = setInterval(() => setSeconds((s) => s + 1), 1000);
    return () => clearInterval(id);
  }, []);
  return (
    <p className="text-[var(--muted)]" role="status">
      <span className="inline-block w-2 h-2 rounded-full bg-[var(--accent)] animate-pulse mr-2" />
      Thinking… {seconds}s
    </p>
  );
}

function Reply({ content }: { content: string }) {
  const graph = useStore((s) => s.graph);

  const findPart = (label: string) =>
    Object.values(graph.components).find((c) => c.label === label.split('.')[0]);

  return (
    <Markdown
      text={content}
      renderCode={(code) => {
        const netlist = extractNetlistJson(code);
        return netlist ? <CircuitCard code={netlist} /> : null;
      }}
      renderInline={(code) => {
        const part = findPart(code);
        return part ? (
          <button className="font-mono text-[12px] px-1 rounded bg-[var(--accent-soft)] text-[var(--accent)] hover:underline" title="Show on canvas" onClick={() => useStore.getState().selectComponent(part.id)}>
            {code}
          </button>
        ) : null;
      }}
    />
  );
}

/** A circuit proposed by the tutor. Nothing changes until the learner says so. */
function CircuitCard({ code }: { code: string }) {
  const [applied, setApplied] = useState(false);
  const problems = validateNetlist(code);
  const data = JSON.parse(code) as { name?: string; components: { label: string }[] };

  const apply = () => {
    const { graph, loadGraph } = useStore.getState();
    let next = deserializeNetlist(code);
    // Keep the learner's layout when the change only rewires or removes parts.
    const existing = new Set(Object.values(graph.components).map((c) => c.label));
    const keepLayout = data.components.every((c) => existing.has(c.label));
    if (keepLayout) next = preserveComponentLayout(next, graph);
    loadGraph(next, { preserveViewport: keepLayout });
    setApplied(true);
  };

  return (
    <div className="rounded-lg border border-[var(--border)] p-2.5 space-y-2">
      <div className="flex items-center justify-between gap-2">
        <div className="min-w-0">
          <p className="font-semibold truncate">{data.name ?? 'Circuit'}</p>
          <p className="text-[11px] text-[var(--muted)]">{data.components.length} parts</p>
        </div>
        <button className="btn btn-primary" disabled={problems.length > 0} onClick={apply}>
          {applied ? 'Put on canvas again' : 'Put on canvas'}
        </button>
      </div>
      {applied && <p className="text-[11px] text-[var(--muted)]" role="status">Done. Ctrl+Z brings back your previous circuit.</p>}
      {problems.length > 0 && <p className="text-[12px]" style={{ color: 'var(--danger)' }}>This circuit can't be loaded: {problems[0]} Ask the tutor to fix it.</p>}
      <details>
        <summary className="cursor-pointer text-[11px] text-[var(--muted)]">Netlist</summary>
        <pre className="font-mono text-[11px] mt-1 max-h-48 overflow-auto">{code}</pre>
      </details>
    </div>
  );
}
