import React, { useState, useEffect, useRef } from 'react';
import Editor from '@monaco-editor/react';
import { useStore } from '../store';
import { serializeNetlist, deserializeNetlist } from '../model/netlist';
import { saveCircuitCode, loadCircuitCode } from '../services/codeDatabase';

interface CodeEditorModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export function CodeEditorModal({ isOpen, onClose }: CodeEditorModalProps) {
  const graph = useStore(s => s.graph);
  const loadGraph = useStore(s => s.loadGraph);
  
  const [code, setCode] = useState('');
  const [unsavedCode, setUnsavedCode] = useState<string | null>(null);
  const [hasUserEdits, setHasUserEdits] = useState(false);
  const editorRef = useRef<any>(null);

  // Update code when graph changes (only if user hasn't made edits)
  useEffect(() => {
    if (isOpen && !hasUserEdits) {
      console.log('🔄 Graph changed, updating editor...');
      console.log('Graph:', graph);
      const circuitCode = serializeNetlist(graph, 'circuit');
      console.log('Serialized code:', circuitCode);
      setCode(circuitCode);
    }
  }, [isOpen, graph, hasUserEdits]);

  // Load saved or unsaved code on open
  useEffect(() => {
    if (isOpen) {
      console.log('📂 Opening code editor...');
      if (unsavedCode) {
        console.log('Found unsaved code, loading it');
        setCode(unsavedCode);
        setHasUserEdits(true);
      } else {
        loadCircuitCode().then(savedCode => {
          if (savedCode) {
            console.log('Found saved code from SQLite');
            setCode(savedCode);
          } else {
            console.log('No saved code, using current graph');
            const circuitCode = serializeNetlist(graph, 'circuit');
            setCode(circuitCode);
          }
        });
      }
    }
  }, [isOpen]);

  const handleSave = async () => {
    try {
      console.log('💾 Saving circuit code...');
      console.log('Code to save:', code);
      await saveCircuitCode(code);
      const parsedGraph = deserializeNetlist(code);
      console.log('Parsed graph:', parsedGraph);
      loadGraph(parsedGraph);
      setUnsavedCode(null);
      setHasUserEdits(false);
      console.log('✅ Circuit saved and applied successfully!');
      alert('Circuit saved and applied successfully!');
    } catch (err) {
      console.error('❌ Error saving circuit:', err);
      alert('Error saving circuit: ' + err);
    }
  };

  const handleClose = () => {
    console.log('🚪 Closing editor, saving unsaved changes to memory');
    setUnsavedCode(code);
    onClose();
  };

  const handleCodeChange = (value: string | undefined) => {
    console.log('✏️ User edited code');
    setCode(value || '');
    setHasUserEdits(true);
  };

  const handleEditorDidMount = (editor: any) => {
    console.log('📝 Monaco editor mounted');
    editorRef.current = editor;
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm">
      <div className="w-[80%] h-[80%] bg-[#0d1117] border border-[#1e2a3a] rounded-lg shadow-2xl flex flex-col">
        {/* Header */}
        <div className="flex items-center justify-between px-4 py-3 border-b border-[#1e2a3a] bg-[#0d0f14]">
          <h2 className="text-sm font-mono font-bold text-slate-200">Circuit Code Editor</h2>
          <div className="flex gap-2">
            <button
              onClick={handleSave}
              className="px-3 py-1.5 rounded text-xs font-mono bg-green-600 hover:bg-green-700 text-white transition-colors"
            >
              💾 Save & Apply
            </button>
            <button
              onClick={handleClose}
              className="px-3 py-1.5 rounded text-xs font-mono bg-[#1e2a3a] hover:bg-[#2d3a4a] text-slate-200 transition-colors"
            >
              ✕ Close
            </button>
          </div>
        </div>

        {/* Editor */}
        <div className="flex-1 overflow-hidden">
          <Editor
            height="100%"
            defaultLanguage="json"
            value={code}
            onChange={handleCodeChange}
            onMount={handleEditorDidMount}
            theme="vs-dark"
            options={{
              minimap: { enabled: false },
              fontSize: 13,
              lineNumbers: 'on',
              roundedSelection: false,
              scrollBeyondLastLine: false,
              automaticLayout: true,
              tabSize: 2,
              wordWrap: 'on',
            }}
          />
        </div>

        {/* Footer */}
        <div className="px-4 py-2 border-t border-[#1e2a3a] bg-[#0d0f14] text-xs font-mono text-slate-500">
          Changes are preserved until saved. Press Save & Apply to update the circuit.
        </div>
      </div>
    </div>
  );
}
