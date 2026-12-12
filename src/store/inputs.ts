// Reading and flipping the value of an INPUT switch.

import { useStore } from './index';
import { useSimStore } from './simStore';
import type { ComponentId, CircuitGraph, NetId } from '../model/types';

export function inputNet(graph: CircuitGraph, id: ComponentId): NetId | null {
  const comp = graph.components[id];
  return comp ? graph.pins[comp.pinIds[0]]?.netId ?? null : null;
}

export function toggleInput(id: ComponentId): void {
  const netId = inputNet(useStore.getState().graph, id);
  if (!netId) return; // not wired to anything yet
  const current = useSimStore.getState().inputOverrides[netId] ?? 0;
  useSimStore.getState().setInput(netId, current === 1 ? 0 : 1);
}
