import type { ContentGroup, ContentNode, PanelConfig, PropertyFieldConfig } from "../types";

export const createGroup = (): ContentGroup => ({ columnSpan: 1, kind: "group", id: crypto.randomUUID(), name: "New group", direction: "horizontal", gap: 10, align: "stretch", stackOnNarrow: true, weights: [], children: [] });
export const panelContent = (panel: PanelConfig): ContentNode[] => panel.content ?? panel.fields.map(field => ({ kind: "field", fieldId: field.id }));

/** Reject invalid references, duplicate placements and excessive nesting; preserve unplaced fields. */
export function normalizeContent(input: unknown[], fields: PropertyFieldConfig[]): ContentNode[] {
  const remaining = new Set(fields.map(field => field.id));
  const groups = new Set<string>();
  const finite = (value: unknown, fallback: number, min: number, max: number) => typeof value === "number" && Number.isFinite(value) ? Math.min(max, Math.max(min, value)) : fallback;
  const walk = (nodes: unknown[], depth: number): ContentNode[] => nodes.flatMap((node): ContentNode[] => {
    if (!node || typeof node !== "object") return [];
    const n = node as Record<string, unknown>;
    if (n.kind === "field" && typeof n.fieldId === "string" && remaining.delete(n.fieldId)) return [{ kind: "field", fieldId: n.fieldId }];
    if (n.kind !== "group" || depth >= 8) return [];
    const id = typeof n.id === "string" && n.id && !groups.has(n.id) ? n.id : crypto.randomUUID();
    groups.add(id);
    return [{ columnSpan: typeof n.columnSpan === "number" ? Math.round(finite(n.columnSpan, 1, 1, 12)) : "full", kind: "group", id, name: typeof n.name === "string" ? n.name : "Group", direction: n.direction === "vertical" ? "vertical" : "horizontal", gap: finite(n.gap, 10, 0, 100), align: n.align === "start" ? "start" : "stretch", stackOnNarrow: n.stackOnNarrow !== false,
      weights: Array.isArray(n.weights) ? n.weights.map(v => finite(v, 1, 0.1, 100)) : [],
      fixedWidths: Array.isArray(n.fixedWidths) ? n.fixedWidths.map(v => finite(v, 0, 0, 1200)) : [],
      children: walk(Array.isArray(n.children) ? n.children : [], depth + 1) }];
  });
  return [...walk(input, 0), ...[...remaining].map(fieldId => ({ kind: "field" as const, fieldId }))];
}

export function contentFieldIds(nodes: ContentNode[]): string[] {
  return nodes.flatMap(node => node.kind === "field" ? [node.fieldId] : contentFieldIds(node.children));
}
export function groupColumns(group: ContentGroup): string {
  if (group.children.length === 1) return "minmax(0, 1fr)";
  return group.children.map((_, index) => group.fixedWidths?.[index] ? `${group.fixedWidths[index]}px` : `minmax(0, ${group.weights[index] ?? 1}fr)`).join(" ");
}
export function cloneContent(nodes: ContentNode[], fields: Map<string, string>): ContentNode[] {
  return nodes.map(node => node.kind === "field" ? { kind: "field", fieldId: fields.get(node.fieldId) ?? node.fieldId } : { ...structuredClone(node), id: crypto.randomUUID(), children: cloneContent(node.children, fields) });
}

export function contentDepth(node: ContentNode): number { return node.kind === "field" ? 0 : 1 + Math.max(0, ...node.children.map(contentDepth)); }

/** Remove hidden children before creating tracks, retaining each visible child's original sizing. */
export function visibleContent(nodes: ContentNode[], visibleFields: ReadonlySet<string>): ContentNode[] {
  return nodes.flatMap((node): ContentNode[] => {
    if (node.kind === "field") return visibleFields.has(node.fieldId) ? [node] : [];
    const visible = node.children.map((child, index) => ({ nodes: visibleContent([child], visibleFields), index })).filter(child => child.nodes.length > 0);
    if (!visible.length) return [];
    return [{ ...node, children: visible.flatMap(child => child.nodes), weights: visible.map(child => node.weights[child.index] ?? 1), fixedWidths: visible.map(child => node.fixedWidths?.[child.index] ?? 0) }];
  });
}
