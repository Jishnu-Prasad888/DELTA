// Browser mouse behaviour that would interrupt work on a circuit.

/** Where a middle click means something: paste on Linux, column select in code. */
function takesText(target: EventTarget | null): boolean {
  const el = target as HTMLElement | null;
  return !!el?.closest?.('input, textarea, [contenteditable="true"], .monaco-editor');
}

const holdsFiles = (e: DragEvent) => !!e.dataTransfer?.types.includes('Files');

export function installMouseGuards(): () => void {
  // Where the middle button went down, if not on text.
  let middleFromOutsideText = false;

  const onMouseDown = (e: MouseEvent) => {
    if (e.button === 1) {
      middleFromOutsideText = !takesText(e.target);
      if (middleFromOutsideText) e.preventDefault(); // no autoscroll
    }
    if (e.button === 3 || e.button === 4) e.preventDefault(); // no back/forward
  };
  const onMouseUp = (e: MouseEvent) => {
    // A middle drag that ends over a text box must not paste into it.
    if (e.button === 1 && middleFromOutsideText) e.preventDefault();
    if (e.button === 3 || e.button === 4) e.preventDefault();
  };
  const onAuxClick = (e: MouseEvent) => {
    if (e.button === 1 && !takesText(e.target)) e.preventDefault();
  };
  // Dropping a file anywhere would otherwise replace the app with that file.
  const onDrag = (e: DragEvent) => {
    if (holdsFiles(e)) e.preventDefault();
  };

  window.addEventListener('mousedown', onMouseDown, true);
  window.addEventListener('mouseup', onMouseUp, true);
  window.addEventListener('auxclick', onAuxClick, true);
  window.addEventListener('dragover', onDrag);
  window.addEventListener('drop', onDrag);
  return () => {
    window.removeEventListener('mousedown', onMouseDown, true);
    window.removeEventListener('mouseup', onMouseUp, true);
    window.removeEventListener('auxclick', onAuxClick, true);
    window.removeEventListener('dragover', onDrag);
    window.removeEventListener('drop', onDrag);
  };
}
