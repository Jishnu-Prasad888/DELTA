// Dragging a panel edge. The pointer is captured, so the drag cannot be left
// running by a release outside the window or a context menu.

export function dragResize(
  e: React.PointerEvent<HTMLElement>,
  cursor: 'col-resize' | 'row-resize',
  onMove: (dx: number, dy: number) => void,
): void {
  if (e.button !== 0) return;
  e.preventDefault();
  const handle = e.currentTarget;
  const { pointerId, clientX, clientY } = e;
  handle.setPointerCapture(pointerId);
  document.body.style.cursor = cursor;
  document.body.style.userSelect = 'none';

  const move = (ev: PointerEvent) => {
    if (ev.pointerId !== pointerId) return;
    if (ev.buttons & 1) onMove(ev.clientX - clientX, ev.clientY - clientY);
    else stop();
  };
  const stop = () => {
    handle.removeEventListener('pointermove', move);
    handle.removeEventListener('pointerup', stop);
    handle.removeEventListener('lostpointercapture', stop);
    if (handle.hasPointerCapture(pointerId)) handle.releasePointerCapture(pointerId);
    document.body.style.cursor = '';
    document.body.style.userSelect = '';
  };
  handle.addEventListener('pointermove', move);
  handle.addEventListener('pointerup', stop);
  handle.addEventListener('lostpointercapture', stop);
}
