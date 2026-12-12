// Browser mouse behaviour that would interrupt work on a circuit.

const holdsFiles = (e: DragEvent) => !!e.dataTransfer?.types.includes('Files');

export function installMouseGuards(): () => void {
  // The middle button only pans: no autoscroll and, on Linux, no pasting of
  // whatever text happens to be highlighted, text boxes included.
  let middleReleased = -Infinity;

  const onMouseDown = (e: MouseEvent) => {
    if (e.button === 1 || e.button === 3 || e.button === 4) e.preventDefault(); // nor back/forward
  };
  const onMouseUp = (e: MouseEvent) => {
    if (e.button === 1) middleReleased = e.timeStamp;
    if (e.button === 1 || e.button === 3 || e.button === 4) e.preventDefault();
  };
  const onAuxClick = (e: MouseEvent) => {
    if (e.button === 1) e.preventDefault();
  };
  // Some browsers paste through a paste event whatever the mouse events say.
  const onPaste = (e: ClipboardEvent) => {
    if (e.timeStamp - middleReleased < 100) {
      e.preventDefault();
      e.stopPropagation();
    }
  };
  // Dropping a file anywhere would otherwise replace the app with that file.
  const onDrag = (e: DragEvent) => {
    if (holdsFiles(e)) e.preventDefault();
  };

  window.addEventListener('mousedown', onMouseDown, true);
  window.addEventListener('mouseup', onMouseUp, true);
  window.addEventListener('auxclick', onAuxClick, true);
  window.addEventListener('paste', onPaste, true);
  window.addEventListener('dragover', onDrag);
  window.addEventListener('drop', onDrag);
  return () => {
    window.removeEventListener('mousedown', onMouseDown, true);
    window.removeEventListener('mouseup', onMouseUp, true);
    window.removeEventListener('auxclick', onAuxClick, true);
    window.removeEventListener('paste', onPaste, true);
    window.removeEventListener('dragover', onDrag);
    window.removeEventListener('drop', onDrag);
  };
}
