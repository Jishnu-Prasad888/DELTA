// A small, safe Markdown renderer for tutor replies. It builds React elements,
// so nothing from the model is ever treated as HTML.

import React from 'react';

interface Props {
  text: string;
  /** Render a fenced code block; return null to show it as plain code. */
  renderCode?: (code: string) => React.ReactNode | null;
  /** Called for `inline code`, so component labels can become buttons. */
  renderInline?: (code: string) => React.ReactNode | null;
}

function inline(text: string, props: Props): React.ReactNode[] {
  return text.split(/(`[^`]+`|\*\*[^*]+\*\*|\*[^*\s][^*]*\*)/g).map((part, i) => {
    if (part.startsWith('`') && part.endsWith('`') && part.length > 1) {
      const code = part.slice(1, -1);
      return (
        <React.Fragment key={i}>
          {props.renderInline?.(code) ?? <code className="font-mono text-[12px] px-1 rounded bg-[var(--panel-soft)]">{code}</code>}
        </React.Fragment>
      );
    }
    if (part.startsWith('**') && part.endsWith('**') && part.length > 4) return <strong key={i}>{inline(part.slice(2, -2), props)}</strong>;
    if (part.startsWith('*') && part.endsWith('*') && part.length > 2) return <em key={i}>{part.slice(1, -1)}</em>;
    return part;
  });
}

const cells = (row: string) => row.trim().replace(/^\||\|$/g, '').split('|').map((c) => c.trim());

export function Markdown(props: Props) {
  const lines = props.text.split('\n');
  const blocks: React.ReactNode[] = [];
  let i = 0;

  const isBlockStart = (l: string) => /^\s*(```|#{1,6}\s|[-*]\s|\d+\.\s|\|)/.test(l);

  while (i < lines.length) {
    const line = lines[i];
    const key = blocks.length;

    if (!line.trim()) {
      i++;
    } else if (/^\s*```/.test(line)) {
      const body: string[] = [];
      i++;
      while (i < lines.length && !/^\s*```/.test(lines[i])) body.push(lines[i++]);
      i++;
      const code = body.join('\n');
      blocks.push(
        <React.Fragment key={key}>
          {props.renderCode?.(code) ?? (
            <pre className="font-mono text-[12px] p-2 rounded-md bg-[var(--panel-soft)] overflow-x-auto">{code}</pre>
          )}
        </React.Fragment>,
      );
    } else if (/^#{1,6}\s/.test(line)) {
      blocks.push(<h3 key={key} className="font-semibold">{inline(line.replace(/^#+\s/, ''), props)}</h3>);
      i++;
    } else if (/^\s*([-*]|\d+\.)\s/.test(line)) {
      const ordered = /^\s*\d+\./.test(line);
      const items: string[] = [];
      while (i < lines.length && /^\s*([-*]|\d+\.)\s/.test(lines[i])) items.push(lines[i++].replace(/^\s*([-*]|\d+\.)\s/, ''));
      const List = ordered ? 'ol' : 'ul';
      blocks.push(
        <List key={key} className={`pl-5 space-y-1 ${ordered ? 'list-decimal' : 'list-disc'}`}>
          {items.map((item, k) => <li key={k}>{inline(item, props)}</li>)}
        </List>,
      );
    } else if (/^\s*\|/.test(line) && /^\s*\|?\s*:?-{2,}/.test(lines[i + 1] ?? '')) {
      const head = cells(line);
      i += 2;
      const rows: string[][] = [];
      while (i < lines.length && /^\s*\|/.test(lines[i])) rows.push(cells(lines[i++]));
      blocks.push(
        <div key={key} className="overflow-x-auto">
          <table className="font-mono text-[12px] tabular-nums">
            <thead><tr>{head.map((c, k) => <th key={k} className="px-2 py-1 border-b border-[var(--border-strong)] text-left">{inline(c, props)}</th>)}</tr></thead>
            <tbody>{rows.map((r, j) => <tr key={j}>{r.map((c, k) => <td key={k} className="px-2 py-0.5 border-b border-[var(--border)]">{inline(c, props)}</td>)}</tr>)}</tbody>
          </table>
        </div>,
      );
    } else {
      const paragraph = [line];
      i++;
      while (i < lines.length && lines[i].trim() && !isBlockStart(lines[i])) paragraph.push(lines[i++]);
      blocks.push(<p key={key}>{inline(paragraph.join(' '), props)}</p>);
    }
  }

  return <div className="space-y-2 leading-relaxed break-words">{blocks}</div>;
}
