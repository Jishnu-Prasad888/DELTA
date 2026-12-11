// Each saved circuit keeps its own copy of the code.
const storageKey = () => `delta-circuit-code:${localStorage.getItem('delta:current-project') ?? ''}`;

export async function saveCircuitCode(code: string): Promise<void> {
  localStorage.setItem(storageKey(), code);
}

export async function loadCircuitCode(): Promise<string | null> {
  return localStorage.getItem(storageKey());
}
