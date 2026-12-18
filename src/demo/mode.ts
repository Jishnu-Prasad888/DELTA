// Set only on the demo page, where the tutor is scripted and there is no server.

export interface Demo {
  questions: string[];
  answer(question: string): string;
}

export const demo = (): Demo | undefined => (globalThis as { deltaDemo?: Demo }).deltaDemo;
