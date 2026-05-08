import React from 'react';
import { Toolbar } from './Toolbar';
import { Sidebar } from './Sidebar';
import { Canvas } from './Canvas';

export function App() {
  return (
    <div className="flex flex-col h-screen w-screen overflow-hidden bg-surface text-slate-200 font-ui">
      <Toolbar />
      <div className="flex flex-1 overflow-hidden">
        <Sidebar />
        <Canvas />
      </div>
    </div>
  );
}
