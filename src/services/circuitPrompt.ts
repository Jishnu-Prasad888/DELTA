// ─── src/services/circuitPrompt.ts ───────────────────────────────────────────
//
// What an agent CLI needs to know to write DELTA netlists, and the checks run
// on the netlists it sends back.
//
// ─────────────────────────────────────────────────────────────────────────────

import {
  BUILTIN_COMPONENT_DEFS,
  getComponentDef,
  getCustomComponentDefs,
  type ComponentDef,
} from "../model/types.ts";

/** One line per placeable component: kind, pins and what it does. */
export function componentCatalog(): string {
  const defs: ComponentDef[] = [
    ...Object.values(BUILTIN_COMPONENT_DEFS).filter((d) => d.kind !== "JUNCTION"),
    ...Object.values(getCustomComponentDefs()),
  ];
  return defs
    .map((d) => {
      const ins = d.inputs.map((p) => p.name).join(", ") || "none";
      const outs = d.outputs.map((p) => p.name).join(", ") || "none";
      const notes = [d.sequential ? "sequential, rising-edge CLK" : "", d.description ?? ""]
        .filter(Boolean)
        .join("; ");
      return `- ${d.kind}: inputs [${ins}] → outputs [${outs}]${notes ? ` — ${notes}` : ""}`;
    })
    .join("\n");
}

export const FORMAT_RULES = `DELTA netlist format (JSON):
{
  "version": 2,
  "name": "<circuit name>",
  "components": [ { "kind": "<KIND>", "label": "<unique label>" }, ... ],
  "connections": [ ["<Label>.<outputPin>", "<Label>.<inputPin>"], ... ]
}
Rules:
- "version" must be 2.
- Every label must be unique. Use INPUT for circuit inputs and OUTPUT for circuit outputs; their labels are the signal names (e.g. "A", "Cin", "Sum").
- INPUT and CLOCK drive their output pin "Q"; OUTPUT receives on its input pin "D".
- Each connection goes from an output pin to an input pin, written "Label.Pin" using the exact pin names below.
- One output may feed many inputs. Each input pin takes exactly one connection.
- Only use component kinds from the list below. Every pin is 1 bit wide.`;

/** Pull the netlist JSON out of an agent's answer (fenced or bare). */
export function extractNetlistJson(answer: string): string | null {
  const fenced = [...answer.matchAll(/```(?:json)?\s*\n([\s\S]*?)```/g)].map((m) => m[1].trim());
  const candidates = [...fenced, answer.trim()];
  const first = answer.indexOf("{");
  const last = answer.lastIndexOf("}");
  if (first !== -1 && last > first) candidates.push(answer.slice(first, last + 1));

  for (const text of candidates) {
    try {
      const data = JSON.parse(text);
      if (data && typeof data === "object" && Array.isArray(data.components)) {
        return JSON.stringify(data, null, 2);
      }
    } catch {
      /* try the next candidate */
    }
  }
  return null;
}

/** Problems that would make the netlist fail to load or silently lose wires. */
export function validateNetlist(code: string): string[] {
  let data: any;
  try {
    data = JSON.parse(code);
  } catch (err) {
    return [`Not valid JSON: ${(err as Error).message}`];
  }
  const problems: string[] = [];
  if (data?.version !== 2) problems.push(`"version" must be 2.`);
  if (!Array.isArray(data?.components)) return [...problems, `"components" must be an array.`];
  if (!Array.isArray(data?.connections)) problems.push(`"connections" must be an array.`);

  const pinsByLabel = new Map<string, { inputs: Set<string>; outputs: Set<string> }>();
  for (const c of data.components) {
    const label = String(c?.label ?? "");
    const def = getComponentDef(String(c?.kind ?? ""));
    if (!label) problems.push(`A component has no label.`);
    else if (pinsByLabel.has(label)) problems.push(`Duplicate label "${label}".`);
    if (!def || c.kind === "JUNCTION") {
      problems.push(`Unknown component kind "${c?.kind}" (label "${label}").`);
      continue;
    }
    pinsByLabel.set(label, {
      inputs: new Set(def.inputs.map((p) => p.name)),
      outputs: new Set(def.outputs.map((p) => p.name)),
    });
  }

  const driven = new Set<string>();
  for (const conn of Array.isArray(data.connections) ? data.connections : []) {
    if (!Array.isArray(conn) || conn.length !== 2) {
      problems.push(`Connection ${JSON.stringify(conn)} must be a ["from", "to"] pair.`);
      continue;
    }
    for (const ref of conn) {
      const [label, pin] = String(ref).split(".");
      const pins = pinsByLabel.get(label);
      if (!pins) problems.push(`Connection uses unknown label in "${ref}".`);
      else if (!pins.inputs.has(pin) && !pins.outputs.has(pin)) {
        problems.push(
          `"${ref}": no pin "${pin}". Pins of ${label} are ${[...pins.inputs, ...pins.outputs].join(", ")}.`,
        );
      }
    }
    const to = String(conn[1]);
    const [toLabel, toPin] = to.split(".");
    if (pinsByLabel.get(toLabel)?.inputs.has(toPin)) {
      if (driven.has(to)) problems.push(`Input "${to}" is connected more than once.`);
      driven.add(to);
    }
  }
  return problems;
}
