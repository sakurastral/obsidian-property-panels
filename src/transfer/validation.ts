import { contentDepth, contentFieldIds, cloneContent } from "../layout/content-tree";
import { validFilters } from "../filters/filters";
import { FIELD_TYPES, normalizePanel, POSITIONS } from "../settings/settings-normalizer";
import type { ContentNode, PanelConfig, PropertyFieldConfig } from "../types";
import { distinct, identifier, list, object } from "./scope";

export function decode(text: string): Record<string, unknown> {
  if (text.length > 10_000_000) throw new Error("This configuration exceeds 10 million characters.");
  const input: unknown = JSON.parse(text.trim());
  if (!object(input)) throw new Error("Expected a JSON object.");
  return input;
}
function fieldIds(fields: unknown): string[] {
  return distinct(list(fields).map(field => {
    if (!object(field) || !FIELD_TYPES.includes(field.type as PropertyFieldConfig["type"]) ||
        typeof field.property !== "string") throw new Error("Invalid field.");
    if (field.optionSource !== undefined && !object(field.optionSource)) throw new Error("Invalid option source.");
    if (field.property === "__proto__" || field.property === "constructor" || field.property === "prototype") throw new Error("Reserved property name.");
    if (object(field.optionSource)) {
      const source = field.optionSource;
      if (source.type === "static") {
        for (const item of list(source.options)) {
          if (!object(item) || typeof item.value !== "string" || typeof item.label !== "string") throw new Error("Invalid static option.");
        }
      } else if (typeof source.path !== "string") throw new Error("Invalid option path.");
    }
    return identifier(field.id);
  }), id => id);
}
function tree(nodes: unknown, ids: Set<string>, groups = new Set<string>(), depth = 0): void {
  for (const node of list(nodes)) {
    if (!object(node)) throw new Error("Invalid content.");
    if (node.kind === "field" && ids.delete(identifier(node.fieldId))) continue;
    if (node.kind !== "group" || depth >= 8) throw new Error("Invalid field reference or group depth.");
    const id = identifier(node.id);
    if (groups.has(id)) throw new Error("Duplicate group ID.");
    groups.add(id);
    tree(node.children, ids, groups, depth + 1);
  }
  if (!depth && ids.size) throw new Error("Unplaced field in content.");
}
export function checkPanels(input: unknown): void {
  distinct(list(input).map(panel => {
    if (!object(panel) || typeof panel.name !== "string" || !POSITIONS.includes(panel.position as PanelConfig["position"]) ||
        typeof panel.enabled !== "boolean") throw new Error("Invalid panel.");
    const ids = fieldIds(panel.fields);
    if (panel.content !== undefined) tree(panel.content, new Set(ids));
    const clean = normalizePanel(panel);
    const raw = list(panel.fields);
    clean.fields.forEach((field, index) => {
      const original = raw[index];
      if (object(original) && original.optionSource !== undefined && !field.optionSource) throw new Error("Unknown option source.");
      if (field.optionSource?.filters && !validFilters(field.optionSource.filters)) throw new Error("Invalid option filter.");
    });
    return identifier(panel.id);
  }), id => id);
}

export function copyNode(panel: PanelConfig, node: ContentNode): string {
  const ids = new Set(contentFieldIds([node]));
  const fields = panel.fields.filter(field => ids.has(field.id));
  return JSON.stringify({ format: "property-panels/content", version: 1, node, fields }, null, 2);
}
export function readNode(text: string, depth: number): { node: ContentNode; fields: PropertyFieldConfig[] } {
  const input = decode(text);
  if (input.format !== "property-panels/content" || input.version !== 1) throw new Error("Copy a Property Panels field or group first.");
  const fragment = { id: "fragment", name: "", enabled: true, position: "after-properties", fields: input.fields, content: [input.node] };
  checkPanels([fragment]);
  const panel = normalizePanel(fragment);
  const root = panel.content![0]!;
  if (depth + contentDepth(root) > 8) throw new Error("Pasting here would exceed eight levels of groups.");
  const remap = new Map<string, string>();
  for (const field of panel.fields) {
    const id = crypto.randomUUID();
    remap.set(field.id, id);
    field.id = id;
  }
  return { node: cloneContent([root], remap)[0]!, fields: panel.fields };
}
