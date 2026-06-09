const STORAGE_KEY = 'delta-circuit-code';

export async function saveCircuitCode(code: string): Promise<void> {
  localStorage.setItem(STORAGE_KEY, code);
}

export async function loadCircuitCode(): Promise<string | null> {
  return localStorage.getItem(STORAGE_KEY);
}
