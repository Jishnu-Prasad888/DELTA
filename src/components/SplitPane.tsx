import React from 'react';
import type { PanelTab } from '../types/panel';

interface Props {
  splitTab: PanelTab | null;
  activeTab: PanelTab;
  renderContent: (tab: PanelTab) => React.ReactNode;
}

const LABEL: Record<PanelTab, string> = {
  timing: 'Timing',
  inputs: 'Inputs',
  debug: 'Debug',
};

export function SplitPane({ splitTab, activeTab, renderContent }: Props) {
  if (!splitTab) return <>{renderContent(activeTab)}</>;

  const leftContent = activeTab === splitTab
    ? (
        <div className="flex-1 flex items-center justify-center text-[11px] font-mono text-[var(--muted)]">
          This tab is pinned on the right. Switch tabs to view others here.
        </div>
      )
    : renderContent(activeTab);

  return (
    <div className="flex flex-1 min-h-0 border-t border-[var(--border)]">
      <div className="flex-1 min-w-0 border-r border-[var(--border)] flex flex-col min-h-0">
        {leftContent}
      </div>
      <div className="w-[48%] min-w-[320px] max-w-[60%] flex flex-col min-h-0 bg-[var(--panel-soft)]">
        <div className="px-3 py-2 border-b border-[var(--border)] text-[11px] font-mono text-[var(--muted)] uppercase tracking-wide">
          Pinned: {LABEL[splitTab]}
        </div>
        <div className="flex-1 min-h-0 flex flex-col">
          {renderContent(splitTab)}
        </div>
      </div>
    </div>
  );
}
