import React, { useState, useEffect, useRef, useCallback } from "react";
import { createPortal } from "react-dom";
import Editor, { type Monaco } from "@monaco-editor/react";
import { useStore } from "../store";
import { serializeNetlist, deserializeNetlist } from "../model/netlist";
import { preserveComponentLayout } from "../model/graph";
import { saveCircuitCode, loadCircuitCode } from "../services/codeDatabase";

// ─── Types ────────────────────────────────────────────────────────────────────

type ThemeId =
  | "circuit-dark"
  | "circuit-light"
  | "phosphor"
  | "midnight-blue"
  | "soft-light";

interface ThemeMeta {
  id: ThemeId;
  label: string;
  monacoTheme: string;
  isDark: boolean;
  bg: string;
  surface: string;
  border: string;
  text: string;
  textMuted: string;
  accent: string;
  btnPrimary: string;
  btnSecondary: string;
  statusBar: string;
  errorPanel: string;
  errorBorder: string;
  errorText: string;
  errorTimestamp: string;
  errorHover: string;
}

interface ErrorEntry {
  id: string;
  message: string;
  timestamp: Date;
  copied: boolean;
}

// ─── Themes ───────────────────────────────────────────────────────────────────

const THEMES: ThemeMeta[] = [
  {
    id: "circuit-dark",
    label: "Circuit Dark",
    monacoTheme: "vs-dark",
    isDark: true,
    bg: "#0d0f14",
    surface: "#12151c",
    border: "#1e2330",
    text: "#e2e8f0",
    textMuted: "#4a5568",
    accent: "#3b82f6",
    btnPrimary: "#22c55e",
    btnSecondary: "#1e2a3a",
    statusBar: "#0d0f14",
    errorPanel: "#110d0d",
    errorBorder: "#3a1a1a",
    errorText: "#fca5a5",
    errorTimestamp: "#6b2d2d",
    errorHover: "#1c1010",
  },
  {
    id: "phosphor",
    label: "Phosphor",
    monacoTheme: "phosphor-dark",
    isDark: true,
    bg: "#0a0e0a",
    surface: "#0d130d",
    border: "#1a2e1a",
    text: "#a3e6a3",
    textMuted: "#2d5c2d",
    accent: "#22c55e",
    btnPrimary: "#22c55e",
    btnSecondary: "#1a2e1a",
    statusBar: "#080d08",
    errorPanel: "#0d0a08",
    errorBorder: "#2e1a0a",
    errorText: "#fbbf80",
    errorTimestamp: "#5c3a1a",
    errorHover: "#160f08",
  },
  {
    id: "midnight-blue",
    label: "Midnight Blue",
    monacoTheme: "midnight-blue",
    isDark: true,
    bg: "#080c18",
    surface: "#0d1325",
    border: "#1a2340",
    text: "#c5d4f0",
    textMuted: "#3a4a6a",
    accent: "#60a5fa",
    btnPrimary: "#3b82f6",
    btnSecondary: "#1a2340",
    statusBar: "#060a14",
    errorPanel: "#0e0810",
    errorBorder: "#3a1a40",
    errorText: "#e4a5fc",
    errorTimestamp: "#5c2d6a",
    errorHover: "#150d18",
  },
  {
    id: "soft-light",
    label: "Soft Light",
    monacoTheme: "soft-light",
    isDark: false,
    bg: "#f5f6fa",
    surface: "#ffffff",
    border: "#e2e4ea",
    text: "#1e2330",
    textMuted: "#8892a4",
    accent: "#3b82f6",
    btnPrimary: "#22c55e",
    btnSecondary: "#e8eaf0",
    statusBar: "#eceef4",
    errorPanel: "#fff5f5",
    errorBorder: "#fecaca",
    errorText: "#b91c1c",
    errorTimestamp: "#d1a0a0",
    errorHover: "#fef2f2",
  },
  {
    id: "circuit-light",
    label: "Circuit Light",
    monacoTheme: "vs",
    isDark: false,
    bg: "#f8f9fc",
    surface: "#ffffff",
    border: "#dde1ed",
    text: "#1a1e2e",
    textMuted: "#7a84a0",
    accent: "#3b82f6",
    btnPrimary: "#2563eb",
    btnSecondary: "#e4e6f0",
    statusBar: "#f0f1f8",
    errorPanel: "#fff5f5",
    errorBorder: "#fecaca",
    errorText: "#b91c1c",
    errorTimestamp: "#c0a0a0",
    errorHover: "#fef2f2",
  },
];

// ─── Custom Monaco Themes ─────────────────────────────────────────────────────

function registerMonacoThemes(monaco: Monaco) {
  monaco.editor.defineTheme("phosphor-dark", {
    base: "vs-dark",
    inherit: true,
    rules: [
      { token: "string", foreground: "86efac" },
      { token: "number", foreground: "4ade80" },
      { token: "keyword", foreground: "22c55e", fontStyle: "bold" },
      { token: "comment", foreground: "2d5c2d", fontStyle: "italic" },
      { token: "delimiter", foreground: "4a7a4a" },
      { token: "key", foreground: "6ee7b7" },
    ],
    colors: {
      "editor.background": "#0a0e0a",
      "editor.foreground": "#a3e6a3",
      "editor.lineHighlightBackground": "#0d150d",
      "editor.selectionBackground": "#1a3a1a",
      "editorCursor.foreground": "#22c55e",
      "editorLineNumber.foreground": "#2d5c2d",
      "editorLineNumber.activeForeground": "#4ade80",
      "scrollbarSlider.background": "#1a2e1a80",
      "scrollbarSlider.hoverBackground": "#2d5c2d80",
    },
  });

  monaco.editor.defineTheme("midnight-blue", {
    base: "vs-dark",
    inherit: true,
    rules: [
      { token: "string", foreground: "93c5fd" },
      { token: "number", foreground: "67e8f9" },
      { token: "keyword", foreground: "818cf8", fontStyle: "bold" },
      { token: "comment", foreground: "3a4a6a", fontStyle: "italic" },
      { token: "delimiter", foreground: "3a5080" },
      { token: "key", foreground: "a5b4fc" },
    ],
    colors: {
      "editor.background": "#080c18",
      "editor.foreground": "#c5d4f0",
      "editor.lineHighlightBackground": "#0d1325",
      "editor.selectionBackground": "#1a2a50",
      "editorCursor.foreground": "#60a5fa",
      "editorLineNumber.foreground": "#1e3060",
      "editorLineNumber.activeForeground": "#60a5fa",
      "scrollbarSlider.background": "#1a234080",
      "scrollbarSlider.hoverBackground": "#25356080",
    },
  });

  monaco.editor.defineTheme("soft-light", {
    base: "vs",
    inherit: true,
    rules: [
      { token: "string", foreground: "0e7a5a" },
      { token: "number", foreground: "0369a1" },
      { token: "keyword", foreground: "4f46e5", fontStyle: "bold" },
      { token: "comment", foreground: "a0aab8", fontStyle: "italic" },
      { token: "delimiter", foreground: "b0bac8" },
      { token: "key", foreground: "0c4a6e" },
    ],
    colors: {
      "editor.background": "#ffffff",
      "editor.foreground": "#1e2330",
      "editor.lineHighlightBackground": "#f0f4ff",
      "editor.selectionBackground": "#dbeafe",
      "editorCursor.foreground": "#3b82f6",
      "editorLineNumber.foreground": "#c8cdd8",
      "editorLineNumber.activeForeground": "#3b82f6",
      "scrollbarSlider.background": "#e2e4ea80",
      "scrollbarSlider.hoverBackground": "#c8cdd880",
    },
  });
}

// ─── SVG Icons ────────────────────────────────────────────────────────────────

const UndoIcon = () => (
  <svg
    width="14"
    height="14"
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="2"
    strokeLinecap="round"
    strokeLinejoin="round"
  >
    <path d="M3 7v6h6" />
    <path d="M21 17a9 9 0 0 0-9-9 9 9 0 0 0-6 2.3L3 13" />
  </svg>
);
const RedoIcon = () => (
  <svg
    width="14"
    height="14"
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="2"
    strokeLinecap="round"
    strokeLinejoin="round"
  >
    <path d="M21 7v6h-6" />
    <path d="M3 17a9 9 0 0 1 9-9 9 9 0 0 1 6 2.3L21 13" />
  </svg>
);
const SaveIcon = () => (
  <svg
    width="13"
    height="13"
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="2"
    strokeLinecap="round"
    strokeLinejoin="round"
  >
    <path d="M19 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11l5 5v11a2 2 0 0 1-2 2z" />
    <polyline points="17 21 17 13 7 13 7 21" />
    <polyline points="7 3 7 8 15 8" />
  </svg>
);
const CloseIcon = () => (
  <svg
    width="12"
    height="12"
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="2"
    strokeLinecap="round"
    strokeLinejoin="round"
  >
    <line x1="18" y1="6" x2="6" y2="18" />
    <line x1="6" y1="6" x2="18" y2="18" />
  </svg>
);
const PaletteIcon = () => (
  <svg
    width="13"
    height="13"
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="2"
    strokeLinecap="round"
    strokeLinejoin="round"
  >
    <circle cx="13.5" cy="6.5" r=".5" fill="currentColor" />
    <circle cx="17.5" cy="10.5" r=".5" fill="currentColor" />
    <circle cx="8.5" cy="7.5" r=".5" fill="currentColor" />
    <circle cx="6.5" cy="12.5" r=".5" fill="currentColor" />
    <path d="M12 2C6.5 2 2 6.5 2 12s4.5 10 10 10c.926 0 1.648-.746 1.648-1.688 0-.437-.18-.835-.437-1.125-.29-.289-.438-.652-.438-1.125a1.64 1.64 0 0 1 1.668-1.668h1.996c3.051 0 5.555-2.503 5.555-5.554C21.965 6.012 17.461 2 12 2z" />
  </svg>
);
const SettingsIcon = () => (
  <svg
    width="13"
    height="13"
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="2"
    strokeLinecap="round"
    strokeLinejoin="round"
  >
    <circle cx="12" cy="12" r="3" />
    <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09a1.65 1.65 0 0 0-1-1.51 1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09a1.65 1.65 0 0 0 1.51-1 1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1Z" />
  </svg>
);
const CheckIcon = () => (
  <svg
    width="11"
    height="11"
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="2.5"
    strokeLinecap="round"
    strokeLinejoin="round"
  >
    <polyline points="20 6 9 17 4 12" />
  </svg>
);
const CopyIcon = () => (
  <svg
    width="12"
    height="12"
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="2"
    strokeLinecap="round"
    strokeLinejoin="round"
  >
    <rect x="9" y="9" width="13" height="13" rx="2" ry="2" />
    <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1" />
  </svg>
);
const TrashIcon = () => (
  <svg
    width="12"
    height="12"
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="2"
    strokeLinecap="round"
    strokeLinejoin="round"
  >
    <polyline points="3 6 5 6 21 6" />
    <path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6" />
    <path d="M10 11v6" />
    <path d="M14 11v6" />
    <path d="M9 6V4a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2" />
  </svg>
);
const ErrorIcon = () => (
  <svg
    width="12"
    height="12"
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="2"
    strokeLinecap="round"
    strokeLinejoin="round"
  >
    <circle cx="12" cy="12" r="10" />
    <line x1="12" y1="8" x2="12" y2="12" />
    <line x1="12" y1="16" x2="12.01" y2="16" />
  </svg>
);
const ChevronIcon = ({ up }: { up: boolean }) => (
  <svg
    width="11"
    height="11"
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="2.5"
    strokeLinecap="round"
    strokeLinejoin="round"
    style={{ transform: up ? "rotate(180deg)" : undefined }}
  >
    <polyline points="6 9 12 15 18 9" />
  </svg>
);

// ─── Error Panel ──────────────────────────────────────────────────────────────

interface ErrorPanelProps {
  errors: ErrorEntry[];
  theme: ThemeMeta;
  onClear: () => void;
  onClose: () => void;
  onCopy: (id: string) => void;
}

function formatTime(d: Date): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
}

function ErrorPanel({
  errors,
  theme,
  onClear,
  onClose,
  onCopy,
}: ErrorPanelProps) {
  return (
    <div
      className="shrink-0 flex flex-col"
      style={{
        background: theme.errorPanel,
        borderTop: `1px solid ${theme.errorBorder}`,
        maxHeight: 200,
      }}
    >
      {/* Panel title bar */}
      <div
        className="flex items-center justify-between px-3 py-1.5 shrink-0"
        style={{ borderBottom: `1px solid ${theme.errorBorder}` }}
      >
        <div className="flex items-center gap-2">
          {/* Tab label — VS Code style */}
          <span
            className="font-mono text-[11px] font-semibold tracking-wider uppercase"
            style={{ color: theme.errorText }}
          >
            Problems
          </span>
          {/* Error count badge */}
          <span
            className="font-mono text-[10px] px-1.5 py-0.5 rounded-sm"
            style={{ background: "#ef444430", color: theme.errorText }}
          >
            {errors.length}
          </span>
        </div>
        <div className="flex items-center gap-1">
          <button
            onClick={onClear}
            title="Clear all"
            className="flex items-center gap-1 px-2 h-6 rounded text-[10px] font-mono transition-opacity hover:opacity-70"
            style={{ color: theme.errorTimestamp }}
          >
            <TrashIcon />
            <span>Clear</span>
          </button>
          <button
            onClick={onClose}
            title="Close panel"
            className="flex items-center justify-center w-6 h-6 rounded transition-opacity hover:opacity-70"
            style={{ color: theme.errorTimestamp }}
          >
            <CloseIcon />
          </button>
        </div>
      </div>

      {/* Error list */}
      <div
        className="overflow-y-auto"
        style={{
          scrollbarWidth: "thin",
          scrollbarColor: `${theme.errorBorder} transparent`,
        }}
      >
        {errors.map((err, idx) => (
          <div
            key={err.id}
            className="flex items-start gap-2.5 px-3 py-2 group"
            style={{
              background:
                idx % 2 === 0 ? "transparent" : `${theme.errorHover}80`,
              borderBottom: `1px solid ${theme.errorBorder}30`,
            }}
          >
            {/* Error icon */}
            <span className="mt-0.5 shrink-0" style={{ color: "#ef4444" }}>
              <ErrorIcon />
            </span>

            {/* Message */}
            <span
              className="font-mono text-[11px] flex-1 leading-relaxed break-all"
              style={{ color: theme.errorText }}
            >
              {err.message}
            </span>

            {/* Timestamp */}
            <span
              className="font-mono text-[10px] shrink-0 mt-0.5 tabular-nums"
              style={{ color: theme.errorTimestamp }}
              title={err.timestamp.toLocaleString()}
            >
              {formatTime(err.timestamp)}
            </span>

            {/* Copy button */}
            <button
              onClick={() => onCopy(err.id)}
              title={err.copied ? "Copied" : "Copy error"}
              className="shrink-0 flex items-center justify-center w-5 h-5 rounded transition-opacity hover:opacity-70 mt-0.5"
              style={{
                color: err.copied ? "#22c55e" : theme.errorTimestamp,
                opacity: err.copied ? 1 : undefined,
              }}
            >
              {err.copied ? <CheckIcon /> : <CopyIcon />}
            </button>
          </div>
        ))}
      </div>
    </div>
  );
}

// ─── Main Component ───────────────────────────────────────────────────────────

interface CodeEditorModalProps {
  isOpen: boolean;
  onClose: () => void;
  mode?: "split";
  collapsed?: boolean;
  onToggleCollapse?: () => void;
  onMinWidthChange?: (width: number) => void;
  onRequestSplit?: () => void;
  /** Inside the dock, which already has a title and a close button. */
  embedded?: boolean;
}

export function CodeEditorModal({ isOpen, onClose, mode = "split", collapsed = false, onToggleCollapse, onMinWidthChange, embedded = false }: CodeEditorModalProps) {
  const graph = useStore((s) => s.graph);
  const loadGraph = useStore((s) => s.loadGraph);

  const [code, setCode] = useState("");
  const [unsavedCode, setUnsavedCode] = useState<string | null>(null);
  const [hasUserEdits, setHasUserEdits] = useState(false);
  const [saveState, setSaveState] = useState<
    "idle" | "saving" | "saved" | "error"
  >("idle");

  // Error panel
  const [errors, setErrors] = useState<ErrorEntry[]>([]);
  const [errorPanelOpen, setErrorPanelOpen] = useState(false);

  // Theme
  const [activeTheme, setActiveTheme] = useState<ThemeId>("soft-light");
  const [themeMenuOpen, setThemeMenuOpen] = useState(false);
  const [monacoReady, setMonacoReady] = useState(false);
  const [wrap, setWrap] = useState<"on" | "off">("on");
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [findBarOpen, setFindBarOpen] = useState(false);
  const [findQuery, setFindQuery] = useState("");
  const [replaceQuery, setReplaceQuery] = useState("");
  const [findMatches, setFindMatches] = useState(0);
  const [findIndex, setFindIndex] = useState(0);
  const [findDecorations, setFindDecorations] = useState<string[]>([]);
  const findInputRef = useRef<HTMLInputElement>(null);
  const [findCaseSensitive, setFindCaseSensitive] = useState(false);
  const [fontSize, setFontSize] = useState(13);
  const [fontFamily, setFontFamily] = useState('"JetBrains Mono", "Fira Code", monospace');
  const [toolbarMinWidth, setToolbarMinWidth] = useState<number>(360);

  const editorRef = useRef<any>(null);
  const monacoRef = useRef<Monaco | null>(null);
  const themeMenuRef = useRef<HTMLDivElement>(null);
  const settingsMenuRef = useRef<HTMLDivElement>(null);
  const headerRef = useRef<HTMLDivElement>(null);
  const saveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const copyTimers = useRef<Map<string, ReturnType<typeof setTimeout>>>(
    new Map(),
  );

  const theme = THEMES.find((t) => t.id === activeTheme) ?? THEMES[0];

  const measureToolbarWidth = useCallback(() => {
    if (!headerRef.current || typeof document === "undefined") return;
    const clone = headerRef.current.cloneNode(true) as HTMLDivElement;
    clone.style.position = "absolute";
    clone.style.visibility = "hidden";
    clone.style.pointerEvents = "none";
    clone.style.width = "max-content";
    clone.style.minWidth = "max-content";
    clone.style.left = "-9999px";
    clone.style.top = "0";
    clone.style.flex = "0 0 auto";

    document.body.appendChild(clone);
    const width = Math.ceil(clone.getBoundingClientRect().width);
    document.body.removeChild(clone);

    setToolbarMinWidth(width);
    onMinWidthChange?.(width);
  }, [onMinWidthChange]);

  // ── Graph → editor ───────────────────────────────────────────────────────
  useEffect(() => {
    if (isOpen && !hasUserEdits) {
      setCode(serializeNetlist(graph, "circuit"));
    }
  }, [isOpen, graph, hasUserEdits]);

  // ── Load on open ─────────────────────────────────────────────────────────
  useEffect(() => {
    if (!isOpen) return;
    if (unsavedCode) {
      setCode(unsavedCode);
      setHasUserEdits(true);
    } else {
      loadCircuitCode().then((saved) => {
        setCode(saved ?? serializeNetlist(graph, "circuit"));
      });
    }
  }, [isOpen]);

  // ── Settings persistence ─────────────────────────────────────────────────
  useEffect(() => {
    if (typeof window === "undefined") return;
    const saved = localStorage.getItem("delta-code-wordwrap");
    if (saved === "off") setWrap("off");
  }, []);

  useEffect(() => {
    if (typeof window === "undefined") return;
    localStorage.setItem("delta-code-wordwrap", wrap);
  }, [wrap]);

  useEffect(() => {
    if (!isOpen) return;

    if (!headerRef.current) return;

    measureToolbarWidth();

    const resizeObserver = typeof ResizeObserver !== "undefined" ? new ResizeObserver(measureToolbarWidth) : null;
    const headerEl = headerRef.current;

    if (resizeObserver && headerEl) {
      resizeObserver.observe(headerEl);
    }

    window.addEventListener("resize", measureToolbarWidth);
    return () => {
      resizeObserver?.disconnect();
      window.removeEventListener("resize", measureToolbarWidth);
    };
  }, [measureToolbarWidth, isOpen, collapsed]);

  // ── Close menus on outside click ─────────────────────────────────────────
  useEffect(() => {
    const handler = (e: MouseEvent) => {
      if (
        themeMenuRef.current &&
        !themeMenuRef.current.contains(e.target as Node)
      ) {
        setThemeMenuOpen(false);
      }
      if (
        settingsMenuRef.current &&
        !settingsMenuRef.current.contains(e.target as Node)
      ) {
        setSettingsOpen(false);
      }
    };
    document.addEventListener("mousedown", handler);
    return () => document.removeEventListener("mousedown", handler);
  }, []);

  // The shortcut listener is registered once, so it reaches Save through a ref.
  const saveRef = useRef<() => void>(() => {});

  // ── Ctrl+S / find shortcuts ──────────────────────────────────────────────
  useEffect(() => {
    if (!isOpen) return;
    const handler = (e: KeyboardEvent) => {
      // Hidden behind another tab or a closed panel: not this editor's keys.
      if (!headerRef.current?.offsetParent) return;
      if ((e.ctrlKey || e.metaKey) && e.key === "s") {
        e.preventDefault();
        saveRef.current();
      } else if ((e.ctrlKey || e.metaKey) && !e.shiftKey && e.key.toLowerCase() === 'f') {
        e.preventDefault();
        setFindBarOpen(true);
        requestAnimationFrame(() => findInputRef.current?.focus());
      } else if ((e.ctrlKey || e.metaKey) && e.shiftKey && e.key.toLowerCase() === 'f') {
        e.preventDefault();
        setFindBarOpen(true);
        requestAnimationFrame(() => findInputRef.current?.focus());
      }
    };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen]);

  useEffect(() => {
    if (editorRef.current) {
      editorRef.current.updateOptions({ fontFamily, fontSize });
    }
  }, [fontFamily, fontSize]);

  // ── Monaco theme switch ──────────────────────────────────────────────────
  useEffect(() => {
    if (monacoReady && monacoRef.current) {
      monacoRef.current.editor.setTheme(theme.monacoTheme);
    }
  }, [activeTheme, monacoReady]);

  // ── Cleanup timers on unmount ────────────────────────────────────────────
  useEffect(() => {
    return () => {
      if (saveTimerRef.current) clearTimeout(saveTimerRef.current);
      copyTimers.current.forEach((t) => clearTimeout(t));
    };
  }, []);

  // ── Save ─────────────────────────────────────────────────────────────────
  const pushError = useCallback((message: string) => {
    const entry: ErrorEntry = {
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      message,
      timestamp: new Date(),
      copied: false,
    };
    setErrors((prev) => [entry, ...prev]);
    setErrorPanelOpen(true);
  }, []);

  const handleSave = useCallback(async () => {
    setSaveState("saving");
    if (saveTimerRef.current) clearTimeout(saveTimerRef.current);
    try {
      await saveCircuitCode(code);
      const parsedGraph = preserveComponentLayout(deserializeNetlist(code), graph);
      loadGraph(parsedGraph, { preserveViewport: true });
      setUnsavedCode(null);
      setHasUserEdits(false);
      setSaveState("saved");
      saveTimerRef.current = setTimeout(() => setSaveState("idle"), 2200);
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      pushError(msg);
      setSaveState("error");
      saveTimerRef.current = setTimeout(() => setSaveState("idle"), 3000);
    }
  }, [code, graph, loadGraph, pushError]);
  saveRef.current = handleSave;

  const handleClose = () => {
    setUnsavedCode(code);
    onClose();
  };

  const handleCodeChange = (value: string | undefined) => {
    setCode(value ?? "");
    setHasUserEdits(true);
    if (saveState === "saved") setSaveState("idle");
  };

  const handleEditorMount = (editor: any, monaco: Monaco) => {
    editorRef.current = editor;
    monacoRef.current = monaco;
    registerMonacoThemes(monaco);
    monaco.editor.setTheme(theme.monacoTheme);
    editor.addCommand(monaco.KeyMod.CtrlCmd | monaco.KeyCode.KeyS, () =>
      handleSave(),
    );
    setMonacoReady(true);
  };

  const handleUndo = () => editorRef.current?.trigger("keyboard", "undo", null);
  const handleRedo = () => editorRef.current?.trigger("keyboard", "redo", null);

  const runFind = useCallback(() => {
    if (!editorRef.current || !monacoRef.current) return;
    setFindBarOpen(true);
    editorRef.current.focus();
  }, []);

  const runReplaceAll = useCallback(() => {
    if (!editorRef.current || !monacoRef.current) return;
    if (!findQuery) return;
    if (!window.confirm(`Replace all occurrences of "${findQuery}"?`)) return;
    const editor = editorRef.current;
    const model = editor.getModel();
    if (!model) return;
    const matches = model.findMatches(findQuery, true, findCaseSensitive, false, null, false);
    const edits = matches.map((m: any) => ({ range: m.range, text: replaceQuery }));
    editor.pushUndoStop();
    model.pushEditOperations([], edits, () => null);
    editor.pushUndoStop();
    setFindBarOpen(true);
  }, [findQuery, replaceQuery]);

  // ── Error panel actions ──────────────────────────────────────────────────
  const handleCopyError = useCallback(
    (id: string) => {
      const entry = errors.find((e) => e.id === id);
      if (!entry) return;
      navigator.clipboard.writeText(entry.message).catch(() => {});
      setErrors((prev) =>
        prev.map((e) => (e.id === id ? { ...e, copied: true } : e)),
      );
      const existing = copyTimers.current.get(id);
      if (existing) clearTimeout(existing);
      const t = setTimeout(() => {
        setErrors((prev) =>
          prev.map((e) => (e.id === id ? { ...e, copied: false } : e)),
        );
        copyTimers.current.delete(id);
      }, 2000);
      copyTimers.current.set(id, t);
    },
    [errors],
  );

  const handleClearErrors = useCallback(() => {
    setErrors([]);
    setErrorPanelOpen(false);
  }, []);

  if (!isOpen) return null;

  const isSplit = mode === "split";
  const isCollapsed = collapsed;

  // ── Derived theme styles ─────────────────────────────────────────────────
  const s = {
    overlay: { background: "rgba(0,0,0,0.65)", backdropFilter: "blur(4px)" },
    modal: { background: theme.bg, border: `1px solid ${theme.border}` },
    header: {
      background: theme.surface,
      borderBottom: `1px solid ${theme.border}`,
    },
    footer: {
      background: theme.statusBar,
      borderTop: `1px solid ${theme.border}`,
    },
    text: { color: theme.text },
    textMuted: { color: theme.textMuted },
    btnPrimary: {
      background:
        saveState === "saving"
          ? theme.textMuted
          : saveState === "error"
            ? "#ef4444"
            : theme.btnPrimary,
      color: "#fff",
    } as React.CSSProperties,
    btnSecondary: {
      background: theme.btnSecondary,
      color: theme.text,
    } as React.CSSProperties,
    btnIcon: {
      background: theme.btnSecondary,
      color: theme.text,
      border: `1px solid ${theme.border}`,
    } as React.CSSProperties,
    divider: { background: theme.border },
    themeMenu: {
      background: theme.surface,
      border: `1px solid ${theme.border}`,
    },
    themeItem: (id: ThemeId) => ({
      background: id === activeTheme ? theme.border : "transparent",
      color: theme.text,
    }),
    // Problems tab in status bar
    problemsTab: {
      background: errorPanelOpen ? theme.border : "transparent",
      color: errors.length > 0 ? "#ef4444" : theme.textMuted,
      border: `1px solid ${errorPanelOpen ? theme.border : "transparent"}`,
    } as React.CSSProperties,
  };

  useEffect(() => {
    if (!findBarOpen) {
      if (editorRef.current) {
        const model = editorRef.current.getModel();
        if (model && findDecorations.length > 0) {
          model.deltaDecorations(findDecorations, []);
          setFindDecorations([]);
        }
      }
      setFindMatches(0);
      setFindIndex(0);
      return;
    }
    if (findBarOpen) {
      requestAnimationFrame(() => findInputRef.current?.focus());
    }
    if (!editorRef.current || !findQuery) {
      setFindMatches(0);
      setFindIndex(0);
      return;
    }
    const editor = editorRef.current;
    const model = editor.getModel();
    if (!model) return;
    const matches = model.findMatches(findQuery, true, false, false, null, false);
    setFindMatches(matches.length);

    const newDecos = matches.map((m: any) => ({
      range: m.range,
      options: {
        inlineClassName: 'code-find-hit',
      },
    }));
    const decoIds = model.deltaDecorations(findDecorations, newDecos as any);
    setFindDecorations(decoIds);

    const sel = editor.getSelection();
    if (sel) {
      const idx = matches.findIndex((m: any) => m.range.equalsRange(sel));
      setFindIndex(idx >= 0 ? idx + 1 : 0);
    } else {
      setFindIndex(matches.length > 0 ? 1 : 0);
    }
  }, [findBarOpen, findQuery, replaceQuery, findDecorations, findCaseSensitive]);

  const saveLabel =
    saveState === "saving"
      ? "Saving..."
      : saveState === "saved"
        ? "Saved"
        : saveState === "error"
          ? "Failed"
          : "Save";

  const headerButtons = (
    <div className="flex flex-nowrap items-center gap-2 min-w-0 flex-shrink-0 justify-end">
      {isSplit && onToggleCollapse && (
        <button
          onClick={onToggleCollapse}
          title={isCollapsed ? "Expand code" : "Collapse code"}
          className="flex items-center gap-1.5 px-2.5 h-7 rounded text-xs font-mono font-medium transition-opacity hover:opacity-85 active:opacity-70"
          style={s.btnSecondary}
        >
          {isCollapsed ? "Expand" : "Collapse"}
        </button>
      )}
      <button
        onClick={handleSave}
        disabled={saveState === "saving"}
        title="Save and apply  (Ctrl+S)"
        className="flex items-center gap-1.5 px-3 h-7 rounded text-xs font-mono font-medium transition-opacity hover:opacity-85 active:opacity-70 disabled:opacity-50"
        style={s.btnPrimary}
      >
        <SaveIcon />
        <span>{saveLabel}</span>
      </button>
      <button
        onClick={handleClose}
        title="Close"
        className="flex items-center justify-center w-7 h-7 rounded transition-opacity hover:opacity-70 active:opacity-50"
        style={s.btnSecondary}
      >
        <CloseIcon />
      </button>
    </div>
  );

  let content: React.ReactNode;

  if (isCollapsed && isSplit) {
    content = (
      <div className="h-full w-full flex items-center justify-center bg-[var(--panel-soft)] border border-[var(--border)] rounded-xl">
        <button
          onClick={onToggleCollapse}
          className="clay-button px-2 py-1 text-[10px]"
          style={{ writingMode: 'vertical-rl' }}
          title="Expand code editor"
        >
          Expand Code
        </button>
      </div>
    );
  } else {
    content = (
      <div
        className={`flex flex-col rounded-xl shadow-2xl overflow-hidden min-h-0 ${isSplit ? 'h-full' : ''}`}
        style={{
          ...s.modal,
          width: "100%",
          height: "100%",
          maxHeight: undefined,
          minHeight: undefined,
          minWidth: toolbarMinWidth,
        }}
      >
      {/* ── Header ─────────────────────────────────────────────────────── */}
      <div
        className="flex flex-nowrap w-full gap-2 px-4 py-2.5 shrink-0 relative items-center"
        ref={headerRef}
        style={s.header}
      >
          {/* Left: title + unsaved dot */}
          <div className="flex items-center gap-2 min-w-0 shrink-0">
            {!embedded && (
              <span
                className="font-mono text-xs font-semibold tracking-wide truncate"
                style={s.text}
              >
                Circuit Editor
              </span>
            )}
            {hasUserEdits && (
              <span
                className="w-1.5 h-1.5 rounded-full shrink-0"
                style={{ background: theme.accent }}
                title="Unsaved changes"
              />
            )}
          </div>

          {/* Center: undo / redo + theme (grows and shrinks) */}
          <div className="flex flex-nowrap items-center justify-center gap-1 flex-1 min-w-0 overflow-hidden">
            <button
              onClick={handleUndo}
              title="Undo  (Ctrl+Z)"
              className="flex items-center justify-center w-7 h-7 rounded transition-opacity hover:opacity-70 active:opacity-50 shrink-0"
              style={s.btnIcon}
            >
              <UndoIcon />
            </button>
            <button
              onClick={handleRedo}
              title="Redo  (Ctrl+Shift+Z)"
              className="flex items-center justify-center w-7 h-7 rounded transition-opacity hover:opacity-70 active:opacity-50 shrink-0"
              style={s.btnIcon}
            >
              <RedoIcon />
            </button>

            <div className="w-px h-4 mx-1.5 shrink-0" style={s.divider} />

            {/* Editor settings (includes word wrap + theme) */}
            <div ref={settingsMenuRef} className="shrink-0">
              <button
                onClick={() => setSettingsOpen(v => !v)}
                title="Editor settings"
                className="flex items-center justify-center w-7 h-7 rounded transition-opacity hover:opacity-70 active:opacity-50"
                style={s.btnIcon}
              >
                <SettingsIcon />
              </button>
              {settingsOpen && (
                <div
                  className="absolute top-full left-1/2 mt-1.5 z-30 rounded-lg overflow-hidden shadow-xl py-1 min-w-[200px]"
                  style={{ ...s.themeMenu, transform: "translateX(-50%)" }}
                >
                  <div className="px-3 py-1 text-[10px] font-mono" style={s.textMuted}>Editor</div>
                  <button
                    onClick={() => setWrap(w => w === "on" ? "off" : "on")}
                    className="w-full flex items-center justify-between gap-3 px-3 py-2 text-left text-xs font-mono transition-opacity hover:opacity-80"
                    style={s.text}
                  >
                    <span>Word wrap</span>
                    <span className="text-[10px] font-semibold" style={s.textMuted}>
                      {wrap === "on" ? "On" : "Off"}
                    </span>
                  </button>
                  <button
                    onClick={() => { setFindBarOpen(v => { const next = !v; if (!v) requestAnimationFrame(() => findInputRef.current?.focus()); return next; }); setSettingsOpen(false); }}
                    className="w-full flex items-center justify-between gap-3 px-3 py-2 text-left text-xs font-mono transition-opacity hover:opacity-80"
                    style={s.text}
                  >
                    <span>Find / Replace bar</span>
                    <span className="text-[10px] font-semibold" style={s.textMuted}>
                      {findBarOpen ? 'Open' : 'Closed'}
                    </span>
                  </button>
                  <div className="px-3 py-1 text-[10px] font-mono" style={s.textMuted}>Font</div>
                  <div className="px-3 pb-2 space-y-1">
                    <div className="flex items-center justify-between text-[11px] font-mono" style={s.text}>
                      <span>Size</span>
                      <div className="flex items-center gap-1">
                        <button
                          className="clay-button h-7 px-2 text-[11px]"
                          onClick={() => setFontSize(s => Math.max(10, s - 1))}
                          disabled={fontSize <= 10}
                        >
                          -
                        </button>
                        <span className="px-2">{fontSize}</span>
                        <button
                          className="clay-button h-7 px-2 text-[11px]"
                          onClick={() => setFontSize(s => Math.min(20, s + 1))}
                          disabled={fontSize >= 20}
                        >
                          +
                        </button>
                      </div>
                    </div>
                    <div className="flex items-center justify-between text-[11px] font-mono" style={s.text}>
                      <span>Family</span>
                      <select
                        value={fontFamily}
                        onChange={(e) => setFontFamily(e.target.value)}
                        className="bg-[var(--panel-soft)] border border-[var(--border)] rounded px-2 py-1 text-[11px] font-mono text-[var(--text)] outline-none focus:border-[var(--accent)] shadow-inner"
                      >
                        <option value='"JetBrains Mono", monospace'>JetBrains Mono</option>
                        <option value='"IBM Plex Mono", monospace'>IBM Plex Mono</option>
                        <option value='"Fira Code", monospace'>Fira Code</option>
                        <option value='"Source Code Pro", monospace'>Source Code Pro</option>
                        <option value='"Space Mono", monospace'>Space Mono</option>
                        <option value='"Recursive", monospace'>Recursive</option>
                        <option value='"PT Mono", monospace'>PT Mono</option>
                        <option value='"Roboto Mono", monospace'>Roboto Mono</option>
                        <option value='monospace'>Monospace</option>
                      </select>
                    </div>
                  </div>

                  <div className="px-3 py-1 text-[10px] font-mono" style={s.textMuted}>Theme</div>
                  {THEMES.map((t) => (
                    <button
                      key={t.id}
                      onClick={() => {
                        setActiveTheme(t.id);
                        setSettingsOpen(false);
                      }}
                      className="w-full flex items-center justify-between gap-3 px-3 py-1.5 text-left text-xs font-mono transition-opacity hover:opacity-80"
                      style={s.themeItem(t.id)}
                    >
                      <span>{t.label}</span>
                      {t.id === activeTheme && <CheckIcon />}
                    </button>
                  ))}
                </div>
              )}
            </div>

            <button
              onClick={() => { setFindBarOpen(true); requestAnimationFrame(() => findInputRef.current?.focus()); }}
              title="Find / Replace"
              className="flex items-center justify-center w-7 h-7 rounded transition-opacity hover:opacity-70 active:opacity-50 shrink-0"
              style={s.btnIcon}
            >
              <SearchIcon />
            </button>
          </div>

          {/* Right: save / collapse / close */}
          <div className="flex flex-nowrap items-center gap-2 shrink-0">
            {isSplit && onToggleCollapse && (
              <button
                onClick={onToggleCollapse}
                title={isCollapsed ? "Expand code" : "Collapse code"}
                className="hidden sm:flex items-center gap-1.5 px-2.5 h-7 rounded text-xs font-mono font-medium transition-opacity hover:opacity-85 active:opacity-70 shrink-0"
                style={s.btnSecondary}
              >
                {isCollapsed ? "Expand" : "Collapse"}
              </button>
            )}
            <button
              onClick={handleSave}
              disabled={saveState === "saving"}
              title="Save and apply  (Ctrl+S)"
              className="flex items-center gap-1.5 px-3 h-7 rounded text-xs font-mono font-medium transition-opacity hover:opacity-85 active:opacity-70 disabled:opacity-50 shrink-0"
              style={s.btnPrimary}
            >
              <SaveIcon />
              <span className="hidden sm:inline">{saveLabel}</span>
            </button>
            {!embedded && (
              <button
                onClick={handleClose}
                title="Close"
                className="flex items-center justify-center w-7 h-7 rounded transition-opacity hover:opacity-70 active:opacity-50 shrink-0"
                style={s.btnSecondary}
              >
                <CloseIcon />
              </button>
            )}
          </div>
        </div>

        {/* ── Editor ─────────────────────────────────────────────────────── */}
        <div
          className="flex-1 min-h-0 overflow-hidden relative"
          style={{ background: theme.bg }}
        >
          {findBarOpen && (
            <>
              <div className="absolute bottom-[64px] right-2 z-20">
                <span className="clay-chip text-[10px] font-mono">{findMatches} match{findMatches === 1 ? '' : 'es'}{findMatches > 0 ? ` · ${findIndex}/${findMatches}` : ''}</span>
              </div>
              <div
                className="absolute bottom-0 left-0 right-0 z-20 px-2 py-2 flex flex-col gap-2 shadow-[var(--shadow)]"
                style={{ background: theme.surface, borderTop: `1px solid ${theme.border}` }}
              >
                <div className="flex items-center gap-2 overflow-x-auto pb-1 findbar-scroll">
                  <input
                    ref={findInputRef}
                    value={findQuery}
                    onChange={(e) => setFindQuery(e.target.value)}
                    placeholder="Find"
                    className="w-32 rounded px-2 py-1 text-[11px] font-mono outline-none flex-shrink-0"
                    style={{
                      background: theme.bg,
                      border: `1px solid ${theme.border}`,
                      color: theme.text,
                    }}
                  />
                  <input
                    value={replaceQuery}
                    onChange={(e) => setReplaceQuery(e.target.value)}
                    placeholder="Replace"
                    className="w-32 rounded px-2 py-1 text-[11px] font-mono outline-none flex-shrink-0"
                    style={{
                      background: theme.bg,
                      border: `1px solid ${theme.border}`,
                      color: theme.text,
                    }}
                  />
                <button className="clay-button h-7 px-2 text-[11px] flex-shrink-0" onClick={() => { setFindBarOpen(true); runFind(); }}>Find</button>
                <button className="clay-button h-7 px-2 text-[11px] flex-shrink-0" onClick={() => {
                  if (!editorRef.current || !findQuery) return;
                  const editor = editorRef.current;
                  const model = editor.getModel();
                  if (!model) return;
                  const matches = model.findMatches(findQuery, true, findCaseSensitive, false, null, false);
                  if (matches.length === 0) return;
                  const sel = editor.getSelection();
                  let idx = 0;
                  if (sel) {
                    const current = matches.findIndex((m: any) => m.range.equalsRange(sel));
                    idx = current >= 0 ? (current + 1) % matches.length : 0;
                  }
                  editor.revealRangeInCenter(matches[idx].range);
                  editor.setSelection(matches[idx].range);
                  setFindIndex(idx + 1);
                }}>Next</button>
                <button className="clay-button h-7 px-2 text-[11px] flex-shrink-0" onClick={() => {
                  if (!editorRef.current || !findQuery) return;
                  const editor = editorRef.current;
                  const model = editor.getModel();
                  if (!model) return;
                  const matches = model.findMatches(findQuery, true, findCaseSensitive, false, null, false);
                  if (matches.length === 0) return;
                  const sel = editor.getSelection();
                  let idx = matches.length - 1;
                  if (sel) {
                    const current = matches.findIndex((m: any) => m.range.equalsRange(sel));
                    idx = current >= 0 ? (current - 1 + matches.length) % matches.length : matches.length - 1;
                  }
                  editor.revealRangeInCenter(matches[idx].range);
                  editor.setSelection(matches[idx].range);
                  setFindIndex(idx + 1);
                }}>Prev</button>
                <button className="clay-button h-7 px-2 text-[11px] flex-shrink-0" onClick={() => {
                  if (!editorRef.current || !findQuery) return;
                  const editor = editorRef.current;
                  const model = editor.getModel();
                  if (!model) return;
                  const sel = editor.getSelection();
                  if (!sel || sel.isEmpty()) return;
                  if (!window.confirm('Replace this occurrence?')) return;
                  model.pushEditOperations([], [{ range: sel, text: replaceQuery }], () => null);
                }}>Replace</button>
                <button className="clay-button h-7 px-2 text-[11px] flex-shrink-0" onClick={runReplaceAll}>Replace All</button>
                <button
                  className={`clay-button h-7 px-2 text-[11px] flex-shrink-0 ${findCaseSensitive ? 'text-[var(--accent)]' : ''}`}
                  title="Case sensitive"
                  onClick={() => setFindCaseSensitive(v => !v)}
                >
                  aA
                </button>
                <button
                  className="clay-button h-7 px-2 text-[11px] flex-shrink-0"
                  onClick={() => { setFindBarOpen(false); }}
                  title="Close find bar"
                >
                  <CloseIcon />
                </button>
                </div>
              </div>
            </>
          )}
          <Editor
            height="100%"
            defaultLanguage="json"
            value={code}
            onChange={handleCodeChange}
            onMount={handleEditorMount}
            theme={theme.monacoTheme}
              options={{
               minimap: { enabled: false },
               fontSize: fontSize,
              fontFamily: fontFamily,
              fontLigatures: true,
              lineNumbers: "on",
              lineNumbersMinChars: 3,
              roundedSelection: true,
              scrollBeyondLastLine: false,
              automaticLayout: true,
              tabSize: 2,
              wordWrap: wrap,
              padding: { top: 12, bottom: 12 },
              renderLineHighlight: "gutter",
              cursorBlinking: "smooth",
              cursorSmoothCaretAnimation: "on",
              smoothScrolling: true,
              bracketPairColorization: { enabled: true },
              guides: { bracketPairs: true },
              scrollbar: {
                verticalScrollbarSize: 6,
                horizontalScrollbarSize: 6,
                useShadows: false,
              },
              overviewRulerLanes: 0,
              hideCursorInOverviewRuler: true,
              renderWhitespace: "none",
              contextmenu: true,
              quickSuggestions: false,
            }}
          />
        </div>

        {/* ── Error panel (VS Code Problems tab) ─────────────────────────── */}
        {errorPanelOpen && errors.length > 0 && (
          <ErrorPanel
            errors={errors}
            theme={theme}
            onClear={handleClearErrors}
            onClose={() => setErrorPanelOpen(false)}
            onCopy={handleCopyError}
          />
        )}

        {/* ── Status / activity bar ───────────────────────────────────────── */}
        <div
          className="flex items-center justify-between px-3 py-1 shrink-0 gap-2"
          style={s.footer}
        >
          {/* Left: Problems tab pill */}
          <button
            onClick={() => errors.length > 0 && setErrorPanelOpen((v) => !v)}
            className="flex items-center gap-1.5 px-2 h-5 rounded text-[10px] font-mono transition-opacity"
            style={s.problemsTab}
            title={
              errors.length > 0
                ? errorPanelOpen
                  ? "Hide problems"
                  : "Show problems"
                : "No problems"
            }
            disabled={errors.length === 0}
          >
            <ErrorIcon />
            <span>
              {errors.length} {errors.length === 1 ? "problem" : "problems"}
            </span>
            {errors.length > 0 && <ChevronIcon up={errorPanelOpen} />}
          </button>

          {/* Right: status text + language */}
          <div className="flex items-center gap-3">
            <span className="font-mono text-[10px]" style={s.textMuted}>
              {saveState === "saved"
                ? "Applied to circuit"
                : hasUserEdits
                  ? "Unsaved  —  Ctrl+S"
                  : "No unsaved changes"}
            </span>
            <span
              className="font-mono text-[10px] px-1.5 py-px rounded-sm"
              style={{ background: theme.border, color: theme.textMuted }}
            >
              JSON
            </span>
          </div>
        </div>
      </div>
    );
  }

  return content;
}
const SearchIcon = () => (
  <svg
    width="12"
    height="12"
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="2"
    strokeLinecap="round"
    strokeLinejoin="round"
  >
    <circle cx="11" cy="11" r="8" />
    <line x1="21" y1="21" x2="16.65" y2="16.65" />
  </svg>
);
