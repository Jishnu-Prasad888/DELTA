// A button with a dropdown that closes on outside click, Escape or selection.

import React, { useEffect, useRef, useState } from 'react';

interface Props {
  label: React.ReactNode;
  title: string;
  className?: string;
  align?: 'left' | 'right';
  width?: number;
  children: (close: () => void) => React.ReactNode;
}

export function Menu({ label, title, className = 'btn', align = 'left', width = 240, children }: Props) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (!ref.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false);
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  return (
    <div className="relative" ref={ref}>
      <button type="button" className={className} title={title} aria-label={title} aria-expanded={open} onClick={() => setOpen((v) => !v)}>
        {label}
      </button>
      {open && (
        <div className={`popover absolute top-full mt-1 z-50 p-1 ${align === 'right' ? 'right-0' : 'left-0'}`} style={{ width }}>
          {children(() => setOpen(false))}
        </div>
      )}
    </div>
  );
}
